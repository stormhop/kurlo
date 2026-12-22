package api

import (
	"encoding/base64"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestReadResponseBytesPagesABinaryBody(t *testing.T) {
	app := NewApp()
	app.keepLargeBodyOutOfTheWindow("req", model.HttpResponse{Body: "\x00\x01\x02\xff", BodyIsBinary: true})
	page := app.ReadResponseBytes("req", 1, 2)
	data, _ := base64.StdEncoding.DecodeString(page.Data)
	if string(data) != "\x01\x02" || page.Offset != 1 || page.TotalBytes != 4 || page.Error != "" {
		t.Fatalf("page = %+v", page)
	}
	if tail := app.ReadResponseBytes("req", 99, 10); tail.Data != "" || tail.Offset != 4 {
		t.Fatalf("tail = %+v", tail)
	}
	if missing := app.ReadResponseBytes("other", 0, 10); missing.Error == "" {
		t.Fatal("a missing body gave no error")
	}
}
