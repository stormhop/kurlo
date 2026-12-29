package api

import (
	"slices"
	"sync"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

var (
	certificateSourcesMu sync.Mutex
	appliedCertificates  []netcfg.CertificateSource
	certificatesApplied  bool
	networkNow           = time.Now
)

func applyCertificateSources(user []string) []model.CertificateFileInfo {
	sources := append([]netcfg.CertificateSource(nil), currentAppPolicy().CACertificates...)
	for _, p := range user {
		sources = append(sources, netcfg.CertificateSource{Path: p, Source: netcfg.SourceUser})
	}
	certificateSourcesMu.Lock()
	defer certificateSourcesMu.Unlock()
	if certificatesApplied && slices.Equal(sources, appliedCertificates) {
		return certificateFileInfos(netcfg.Certificates())
	}
	files := netcfg.SetCertificates(sources)
	appliedCertificates, certificatesApplied = sources, true
	httpTransports.closeAll()
	return certificateFileInfos(files)
}

func resetAppliedCertificates() {
	certificateSourcesMu.Lock()
	appliedCertificates, certificatesApplied = nil, false
	certificateSourcesMu.Unlock()
}

func certificateFileInfos(files []netcfg.CertificateFile) []model.CertificateFileInfo {
	now := networkNow()
	out := make([]model.CertificateFileInfo, 0, len(files))
	for _, file := range files {
		info := model.CertificateFileInfo{Path: file.Path, Source: file.Source, Error: file.Error, Certificates: []model.CertificateInfo{}}
		for _, cert := range file.Certificates {
			info.Certificates = append(info.Certificates, model.CertificateInfo{
				Subject:   cert.Subject,
				Issuer:    cert.Issuer,
				ExpiresAt: cert.NotAfter.UTC().Format(time.RFC3339),
				Expired:   now.After(cert.NotAfter),
			})
		}
		out = append(out, info)
	}
	return out
}

func (a *App) ApplyNetworkSettings(settings model.NetworkSettings) []model.CertificateFileInfo {
	netcfg.SetProxy(netcfg.Proxy{Mode: settings.ProxyMode, URL: settings.ProxyURL, Bypass: settings.ProxyBypass})
	prevSkip := netcfg.SkipTLSVerification()
	netcfg.SetSkipTLSVerification(settings.SkipTLSVerification)
	if prevSkip != settings.SkipTLSVerification {
		httpTransports.closeAll()
	}
	return applyCertificateSources(settings.CACertificates)
}

func (a *App) NetworkCertificates() []model.CertificateFileInfo {
	return certificateFileInfos(netcfg.Certificates())
}

func (a *App) ChooseCertificateFile() string {
	if a.ctx == nil {
		return ""
	}
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Add a CA certificate",
		Filters: []runtime.FileFilter{
			{DisplayName: "Certificates (*.pem, *.crt, *.cer)", Pattern: "*.pem;*.crt;*.cer"},
			{DisplayName: "All files", Pattern: "*"},
		},
	})
	if err != nil {
		return ""
	}
	return path
}
