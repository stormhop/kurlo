package model

type NatsRequest struct {
	Mode           string   `json:"mode,omitempty"`
	Subject        string   `json:"subject,omitempty"`
	Format         string   `json:"format,omitempty"`
	SchemaPath     string   `json:"schemaPath,omitempty"`
	SchemaMessage  string   `json:"schemaMessage,omitempty"`
	ReplyMessage   string   `json:"replyMessage,omitempty"`
	Replies        string   `json:"replies,omitempty"`
	ReplyWaitMs    string   `json:"replyWaitMs,omitempty"`
	JetStream      bool     `json:"jetstream,omitempty"`
	MessageID      string   `json:"messageId,omitempty"`
	Source         string   `json:"source,omitempty"`
	Subjects       []string `json:"subjects,omitempty"`
	QueueGroup     string   `json:"queueGroup,omitempty"`
	Stream         string   `json:"stream,omitempty"`
	StartFrom      string   `json:"startFrom,omitempty"`
	StartValue     string   `json:"startValue,omitempty"`
	StopAfter      string   `json:"stopAfter,omitempty"`
	StopValue      string   `json:"stopValue,omitempty"`
	StopField      string   `json:"stopField,omitempty"`
	InboxPrefix    string   `json:"inboxPrefix,omitempty"`
	HandshakeFirst bool     `json:"handshakeFirst,omitempty"`
	OnMessage      string   `json:"onMessage,omitempty"`
}

type NatsEndpoint struct {
	Subject     string `json:"subject"`
	Service     string `json:"service"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
}

type NatsStream struct {
	Name     string   `json:"name"`
	Subjects []string `json:"subjects"`
	Messages uint64   `json:"messages"`
}

type NatsDiscovery struct {
	Server    string         `json:"server"`
	Version   string         `json:"version"`
	Endpoints []NatsEndpoint `json:"endpoints"`
	Streams   []NatsStream   `json:"streams"`
}

type NatsContext struct {
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	Selected    bool   `json:"selected,omitempty"`
}

type NatsContextSettings struct {
	URL            string   `json:"url"`
	AuthType       string   `json:"authType"`
	Username       string   `json:"username,omitempty"`
	Password       string   `json:"password,omitempty"`
	Token          string   `json:"token,omitempty"`
	Seed           string   `json:"seed,omitempty"`
	Credentials    string   `json:"credentials,omitempty"`
	CertPath       string   `json:"certPath,omitempty"`
	KeyPath        string   `json:"keyPath,omitempty"`
	InboxPrefix    string   `json:"inboxPrefix,omitempty"`
	HandshakeFirst bool     `json:"handshakeFirst,omitempty"`
	Notes          []string `json:"notes"`
}
