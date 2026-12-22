package model

type AmqpRequest struct {
	Mode          string   `json:"mode,omitempty"`
	Exchange      string   `json:"exchange,omitempty"`
	RoutingKey    string   `json:"routingKey,omitempty"`
	Format        string   `json:"format,omitempty"`
	Transient     bool     `json:"transient,omitempty"`
	ContentType   string   `json:"contentType,omitempty"`
	MessageID     string   `json:"messageId,omitempty"`
	CorrelationID string   `json:"correlationId,omitempty"`
	MessageType   string   `json:"messageType,omitempty"`
	Expiration    string   `json:"expiration,omitempty"`
	Priority      string   `json:"priority,omitempty"`
	AppID         string   `json:"appId,omitempty"`
	Source        string   `json:"source,omitempty"`
	BindingKeys   []string `json:"bindingKeys,omitempty"`
	Queue         string   `json:"queue,omitempty"`
	Read          string   `json:"read,omitempty"`
	StopAfter     string   `json:"stopAfter,omitempty"`
	StopValue     string   `json:"stopValue,omitempty"`
	StopField     string   `json:"stopField,omitempty"`
	QueuePrefix   string   `json:"queuePrefix,omitempty"`
	OnMessage     string   `json:"onMessage,omitempty"`
}

type AmqpBroker struct {
	Product string `json:"product"`
	Version string `json:"version"`
	Cluster string `json:"cluster,omitempty"`
}
