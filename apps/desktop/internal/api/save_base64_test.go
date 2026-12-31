package api

import (
	"strings"
	"testing"
)

func TestSaveBase64FileRejectsInvalidContent(t *testing.T) {
	t.Parallel()

	app := &App{}
	if result := app.SaveBase64File("image.png", "not base64!"); !strings.Contains(result.Error, "failed to decode the image") {
		t.Fatalf("expected a decode error, got %#v", result)
	}
	if result := app.SaveBase64File("image.png", "iVBORw0KGgo="); result.Error != "" || result.SavedPath != "" {
		t.Fatalf("expected no file without a window, got %#v", result)
	}
}
