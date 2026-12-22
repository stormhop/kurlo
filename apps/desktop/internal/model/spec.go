package model

type SpecSource struct {
	Name       string   `json:"name"`
	Kind       string   `json:"kind,omitempty"`
	Git        string   `json:"git,omitempty"`
	URL        string   `json:"url,omitempty"`
	File       string   `json:"file,omitempty"`
	Follow     string   `json:"follow,omitempty"`
	Branch     string   `json:"branch,omitempty"`
	Path       string   `json:"path,omitempty"`
	Version    string   `json:"version,omitempty"`
	ProtoPaths []string `json:"protoPaths,omitempty"`

	Headers             []KeyValue `json:"headers,omitempty"`
	SkipTLSVerification bool       `json:"skipTlsVerification,omitempty"`
	Refresh             bool       `json:"-"`
}
