package model

type AppInfo struct {
	Name                  string `json:"name"`
	Version               string `json:"version"`
	Runtime               string `json:"runtime"`
	GoVersion             string `json:"goVersion"`
	Packaged              bool   `json:"packaged"`
	UpdatesDisabled       bool   `json:"updatesDisabled,omitempty"`
	UpdatesDisabledSource string `json:"updatesDisabledSource,omitempty"`
}
