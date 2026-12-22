package model

type KafkaTopic struct {
	SchemaPath  string `json:"schemaPath,omitempty"`
	Name        string `json:"name"`
	Partitions  string `json:"partitions,omitempty"`
	StartOffset string `json:"startOffset,omitempty"`
	EndOffset   string `json:"endOffset,omitempty"`

	SchemaMessage    string `json:"schemaMessage,omitempty"`
	KeySchemaPath    string `json:"keySchemaPath,omitempty"`
	KeySchemaMessage string `json:"keySchemaMessage,omitempty"`
}

type SchemaRegistry struct {
	URL      string `json:"url"`
	Auth     string `json:"auth,omitempty"`
	User     string `json:"user,omitempty"`
	Password string `json:"password,omitempty"`
}

type KafkaRequest struct {
	OnMessage   string       `json:"onMessage,omitempty"`
	SchemaPath  string       `json:"schemaPath,omitempty"`
	Timestamp   string       `json:"timestamp,omitempty"`
	Mode        string       `json:"mode,omitempty"`
	Topic       string       `json:"topic,omitempty"`
	Topics      []KafkaTopic `json:"topics,omitempty"`
	KeyFormat   string       `json:"keyFormat,omitempty"`
	Key         string       `json:"key,omitempty"`
	Partition   string       `json:"partition,omitempty"`
	Format      string       `json:"format,omitempty"`
	Acks        string       `json:"acks,omitempty"`
	Compression string       `json:"compression,omitempty"`
	TLS         bool         `json:"tls,omitempty"`
	Mechanism   string       `json:"mechanism,omitempty"`
	StartFrom   string       `json:"startFrom,omitempty"`
	StartValue  string       `json:"startValue,omitempty"`
	StopAfter   string       `json:"stopAfter,omitempty"`
	StopValue   string       `json:"stopValue,omitempty"`
	StopField   string       `json:"stopField,omitempty"`

	SchemaSource     string `json:"schemaSource,omitempty"`
	SchemaSubject    string `json:"schemaSubject,omitempty"`
	SchemaVersion    string `json:"schemaVersion,omitempty"`
	SchemaMessage    string `json:"schemaMessage,omitempty"`
	KeySchemaSource  string `json:"keySchemaSource,omitempty"`
	KeySchemaPath    string `json:"keySchemaPath,omitempty"`
	KeySchemaSubject string `json:"keySchemaSubject,omitempty"`
	KeySchemaVersion string `json:"keySchemaVersion,omitempty"`
	KeySchemaMessage string `json:"keySchemaMessage,omitempty"`
}
