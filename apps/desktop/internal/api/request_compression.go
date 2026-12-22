package api

import (
	"bytes"
	"compress/gzip"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func compressesRequestBody(req model.HttpRequest) bool {
	if !req.CompressRequestBody || req.Auth.Type == "oauth1" && req.BodyType == "urlencoded" {
		return false
	}
	for _, header := range req.Headers {
		if header.Enabled && strings.EqualFold(strings.TrimSpace(header.Key), "Content-Encoding") {
			return false
		}
	}
	return true
}

func gzipRequestBody(body preparedBody) (preparedBody, error) {
	if body.reader == nil {
		return body, nil
	}
	if text, ok := body.reader.(*strings.Reader); ok {
		if text.Len() == 0 {
			return body, nil
		}
		var compressed bytes.Buffer
		if err := gzipTo(&compressed, text); err != nil {
			return body, err
		}
		body.reader, body.length, body.encoding = bytes.NewReader(compressed.Bytes()), int64(compressed.Len()), "gzip"
		body.getBody = func() (io.ReadCloser, error) {
			return io.NopCloser(bytes.NewReader(compressed.Bytes())), nil
		}
		return body, nil
	}
	if body.cleanup != nil {
		defer body.cleanup()
	}
	file, err := os.CreateTemp("", "kurlo-gzip-*")
	if err != nil {
		return noRequestBody(), fmt.Errorf("failed to compress the request body: %w", err)
	}
	path := file.Name()
	err = gzipTo(file, body.reader)
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		_ = os.Remove(path)
		return noRequestBody(), err
	}
	compressed, err := buildFileRequestBody(path)
	if err != nil {
		_ = os.Remove(path)
		return noRequestBody(), err
	}
	closeFiles := compressed.cleanup
	compressed.contentType, compressed.encoding = body.contentType, "gzip"
	compressed.cleanup = func() {
		closeFiles()
		_ = os.Remove(path)
	}
	return compressed, nil
}

func gzipTo(target io.Writer, source io.Reader) error {
	writer := gzip.NewWriter(target)
	if _, err := io.Copy(writer, source); err != nil {
		return fmt.Errorf("failed to compress the request body: %w", err)
	}
	if err := writer.Close(); err != nil {
		return fmt.Errorf("failed to compress the request body: %w", err)
	}
	return nil
}
