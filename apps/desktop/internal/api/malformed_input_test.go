package api

import (
	"context"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestMalformedServerFramesDoNotPanic(t *testing.T) {
	if got := eioParseFirstOpenPacket("18446744073709551615:0{}"); got != "" {
		t.Fatalf("packet = %q", got)
	}
	if got := eioParseFirstOpenPacket(`3:0{}`); got != "{}" {
		t.Fatalf("packet = %q", got)
	}
	for _, index := range []string{"-1", "1000000000"} {
		for _, kind := range []string{"content_block_start", "content_block_delta"} {
			decoder := &anthropicDecoder{}
			decoder.event(model.SSEEvent{Data: `{"type":"` + kind + `","index":` + index + `,"content_block":{"type":"text"}}`}, func(model.AiDeltaEvent) { t.Error("emitted an invalid block") })
			if kind == "content_block_start" && !strings.Contains(decoder.err, "invalid content block index") {
				t.Errorf("error = %q", decoder.err)
			}
		}
	}
}

func TestMqttSubscribeWithoutAConnectionReportsAnError(t *testing.T) {
	manager := newMqttManager()
	manager.sessions["s"] = &mqttSession{ctx: context.Background()}
	if result := manager.subscribe("s", model.MqttTopic{Name: "a"}); result.OK || result.Error != "MQTT is not connected" {
		t.Fatalf("result = %+v", result)
	}
}
