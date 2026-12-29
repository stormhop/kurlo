package model

type AppInfo struct {
	Name                  string `json:"name"`
	Version               string `json:"version"`
	Runtime               string `json:"runtime"`
	GoVersion             string `json:"goVersion"`
	Packaged              bool   `json:"packaged"`
	UpdatesDisabled       bool   `json:"updatesDisabled,omitempty"`
	UpdatesDisabledSource string `json:"updatesDisabledSource,omitempty"`
	UpdateMirror          string `json:"updateMirror,omitempty"`
	UpdateMirrorSource    string `json:"updateMirrorSource,omitempty"`
	UpdateMirrorError     string `json:"updateMirrorError,omitempty"`
}

type NetworkSettings struct {
	ProxyMode           string   `json:"proxyMode"`
	ProxyURL            string   `json:"proxyUrl"`
	ProxyBypass         string   `json:"proxyBypass"`
	CACertificates      []string `json:"caCertificates"`
	SkipTLSVerification bool     `json:"skipTLSVerification,omitempty"`
}

type CertificateInfo struct {
	Subject   string `json:"subject"`
	Issuer    string `json:"issuer"`
	ExpiresAt string `json:"expiresAt"`
	Expired   bool   `json:"expired,omitempty"`
}

type CertificateFileInfo struct {
	Path         string            `json:"path"`
	Source       string            `json:"source"`
	Certificates []CertificateInfo `json:"certificates"`
	Error        string            `json:"error,omitempty"`
}
