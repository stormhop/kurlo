package netcfg

import (
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	ProxyModeSystem = "system"
	ProxyModeOff    = "off"
	ProxyModeOn     = "on"

	SourceUser   = "user"
	SourcePolicy = "policy"
	SourceEnv    = "env"

	maxCertificateFileBytes = 1 << 20
)

type Proxy struct {
	Mode   string
	URL    string
	Bypass string
}

type CertificateSource struct {
	Path   string
	Source string
}

type Certificate struct {
	Subject  string
	Issuer   string
	NotAfter time.Time
}

type CertificateFile struct {
	Path         string
	Source       string
	Certificates []Certificate
	Error        string
}

type state struct {
	proxy               Proxy
	proxyURL            *url.URL
	proxyErr            error
	bypass              []string
	roots               *x509.CertPool
	files               []CertificateFile
	skipTLSVerification bool
	generation          uint64
}

var (
	mu      sync.RWMutex
	current = &state{proxy: Proxy{Mode: ProxyModeSystem}}
	gen     atomic.Uint64

	systemProxy  = http.ProxyFromEnvironment
	readFile     = readCertificateFile
	systemRoots  = x509.SystemCertPool
	systemProxyM sync.RWMutex
)

func SetSystemProxy(fn func(*http.Request) (*url.URL, error)) {
	systemProxyM.Lock()
	defer systemProxyM.Unlock()
	if fn == nil {
		fn = http.ProxyFromEnvironment
	}
	systemProxy = fn
}

func SetProxy(p Proxy) {
	mode := strings.ToLower(strings.TrimSpace(p.Mode))
	switch mode {
	case ProxyModeOff, ProxyModeOn:
	default:
		mode = ProxyModeSystem
	}
	next := Proxy{Mode: mode, URL: strings.TrimSpace(p.URL), Bypass: strings.TrimSpace(p.Bypass)}
	var parsed *url.URL
	var parseErr error
	if mode == ProxyModeOn {
		parsed, parseErr = ParseProxyURL(next.URL)
	}
	mu.Lock()
	defer mu.Unlock()
	copied := *current
	copied.proxy = next
	copied.proxyURL = parsed
	copied.proxyErr = parseErr
	copied.bypass = ParseBypass(next.Bypass)
	current = &copied
}

func CurrentProxy() Proxy {
	mu.RLock()
	defer mu.RUnlock()
	return current.proxy
}

func ParseProxyURL(raw string) (*url.URL, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, errors.New("proxy is enabled but no proxy URL is configured")
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return nil, fmt.Errorf("invalid proxy URL %q", RedactProxyURL(raw))
	}
	return parsed, nil
}

func ProxyFunc(r *http.Request) (*url.URL, error) {
	mu.RLock()
	s := current
	mu.RUnlock()
	switch s.proxy.Mode {
	case ProxyModeOn:
		if s.proxyErr != nil {
			return nil, s.proxyErr
		}
		if r != nil && r.URL != nil && HostMatchesBypass(r.URL.Hostname(), s.bypass) {
			return nil, nil
		}
		return s.proxyURL, nil
	default:
		systemProxyM.RLock()
		fn := systemProxy
		systemProxyM.RUnlock()
		return fn(r)
	}
}

func ParseBypass(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	fields := strings.FieldsFunc(raw, func(r rune) bool {
		return r == ',' || r == ';' || r == '\n' || r == '\r' || r == ' ' || r == '\t'
	})
	out := make([]string, 0, len(fields))
	for _, field := range fields {
		if v := strings.ToLower(strings.TrimSpace(field)); v != "" {
			out = append(out, v)
		}
	}
	return out
}

func HostMatchesBypass(host string, bypass []string) bool {
	host = strings.ToLower(strings.TrimSpace(host))
	if host == "" {
		return false
	}
	for _, entry := range bypass {
		if entry == "*" {
			return true
		}
		entry = strings.TrimPrefix(strings.TrimPrefix(entry, "*"), ".")
		if entry == "" {
			continue
		}
		if host == entry || strings.HasSuffix(host, "."+entry) {
			return true
		}
	}
	return false
}

func RedactProxyURL(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return s
	}
	scheme := ""
	rest := s
	if i := strings.Index(s, "://"); i >= 0 {
		scheme = s[:i+3]
		rest = s[i+3:]
	}
	authEnd := strings.IndexAny(rest, "/?#")
	if authEnd < 0 {
		authEnd = len(rest)
	}
	authority, tail := rest[:authEnd], rest[authEnd:]
	if at := strings.LastIndex(authority, "@"); at >= 0 {
		authority = "***@" + authority[at+1:]
	}
	return scheme + authority + tail
}

func SetCertificates(sources []CertificateSource) []CertificateFile {
	files := make([]CertificateFile, 0, len(sources))
	var extra []*x509.Certificate
	seen := map[string]bool{}
	for _, source := range sources {
		p := strings.TrimSpace(source.Path)
		if p == "" {
			continue
		}
		key := source.Source + "\x00" + filepath.Clean(p)
		if seen[key] {
			continue
		}
		seen[key] = true
		file := CertificateFile{Path: p, Source: source.Source}
		certs, err := loadCertificates(p)
		if err != nil {
			file.Error = err.Error()
		}
		for _, cert := range certs {
			file.Certificates = append(file.Certificates, Certificate{
				Subject:  certificateName(cert.Subject.CommonName, cert.Subject.String()),
				Issuer:   certificateName(cert.Issuer.CommonName, cert.Issuer.String()),
				NotAfter: cert.NotAfter,
			})
			extra = append(extra, cert)
		}
		files = append(files, file)
	}
	var roots *x509.CertPool
	if len(extra) > 0 {
		base, err := systemRoots()
		if err != nil || base == nil {
			base = x509.NewCertPool()
		}
		for _, cert := range extra {
			base.AddCert(cert)
		}
		roots = base
	}
	mu.Lock()
	defer mu.Unlock()
	copied := *current
	copied.roots = roots
	copied.files = files
	copied.generation = gen.Add(1)
	current = &copied
	return append([]CertificateFile(nil), files...)
}

func Certificates() []CertificateFile {
	mu.RLock()
	defer mu.RUnlock()
	return append([]CertificateFile(nil), current.files...)
}

func RootCAs() *x509.CertPool {
	mu.RLock()
	defer mu.RUnlock()
	return current.roots
}

func Generation() uint64 {
	mu.RLock()
	defer mu.RUnlock()
	return current.generation
}

func SetSkipTLSVerification(skip bool) {
	mu.Lock()
	defer mu.Unlock()
	if current.skipTLSVerification == skip {
		return
	}
	copied := *current
	copied.skipTLSVerification = skip
	copied.generation = gen.Add(1)
	current = &copied
}

func SkipTLSVerification() bool {
	mu.RLock()
	defer mu.RUnlock()
	return current.skipTLSVerification
}

func SkipTLSVerify(enableSSLVerification bool) bool {
	return !enableSSLVerification || SkipTLSVerification()
}

func ApplyRoots(cfg *tls.Config) *tls.Config {
	if cfg == nil {
		cfg = &tls.Config{MinVersion: tls.VersionTLS12}
	}
	if cfg.InsecureSkipVerify || cfg.RootCAs != nil {
		return cfg
	}
	if roots := RootCAs(); roots != nil {
		cfg.RootCAs = roots
	}
	return cfg
}

func certificateName(commonName, full string) string {
	if strings.TrimSpace(commonName) != "" {
		return commonName
	}
	return full
}

func loadCertificates(path string) ([]*x509.Certificate, error) {
	data, err := readFile(path)
	if err != nil {
		return nil, err
	}
	var certs []*x509.Certificate
	rest := data
	for {
		var block *pem.Block
		block, rest = pem.Decode(rest)
		if block == nil {
			break
		}
		if block.Type != "CERTIFICATE" {
			continue
		}
		cert, err := x509.ParseCertificate(block.Bytes)
		if err != nil {
			return certs, fmt.Errorf("invalid certificate in %s: %v", filepath.Base(path), err)
		}
		certs = append(certs, cert)
	}
	if len(certs) == 0 {
		if cert, err := x509.ParseCertificate(data); err == nil {
			return []*x509.Certificate{cert}, nil
		}
		return nil, fmt.Errorf("%s has no PEM or DER certificates", filepath.Base(path))
	}
	return certs, nil
}

func readCertificateFile(path string) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, fmt.Errorf("%s not found", path)
		}
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxCertificateFileBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxCertificateFileBytes {
		return nil, fmt.Errorf("%s is larger than 1 MiB", filepath.Base(path))
	}
	return data, nil
}

type TransportOptions struct {
	SkipTLSVerification bool
	Configure           func(*http.Transport)
}

type Transport struct {
	opts  TransportOptions
	mu    sync.Mutex
	inner *http.Transport
	gen   uint64
	built bool
}

func NewTransport(opts TransportOptions) *Transport {
	return &Transport{opts: opts}
}

func (t *Transport) Current() *http.Transport {
	g := Generation()
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.built && t.gen == g {
		return t.inner
	}
	base, _ := http.DefaultTransport.(*http.Transport)
	var next *http.Transport
	if base != nil {
		next = base.Clone()
	} else {
		next = &http.Transport{}
	}
	next.Proxy = ProxyFunc
	next.TLSClientConfig = ApplyRoots(&tls.Config{
		MinVersion:         tls.VersionTLS12,
		InsecureSkipVerify: t.opts.SkipTLSVerification,
	})
	if t.opts.Configure != nil {
		t.opts.Configure(next)
	}
	if t.inner != nil {
		t.inner.CloseIdleConnections()
	}
	t.inner, t.gen, t.built = next, g, true
	return next
}

func (t *Transport) RoundTrip(req *http.Request) (*http.Response, error) {
	return t.Current().RoundTrip(req)
}

func (t *Transport) CloseIdleConnections() {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.inner != nil {
		t.inner.CloseIdleConnections()
	}
}

func Reset() {
	mu.Lock()
	current = &state{proxy: Proxy{Mode: ProxyModeSystem}, generation: gen.Add(1)}
	mu.Unlock()
	SetSystemProxy(nil)
}
