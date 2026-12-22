package api

import "encoding/base64"

const maxResponseBytesRead = 64 * 1024

type ResponseBytesResult struct {
	Data       string `json:"data"`
	Offset     int    `json:"offset"`
	TotalBytes int    `json:"totalBytes"`
	Error      string `json:"error,omitempty"`
}

func (a *App) ReadResponseBytes(requestID string, offset int, length int) ResponseBytesResult {
	if a.binaryBodies == nil || requestID == "" {
		return ResponseBytesResult{Error: "This response is no longer in memory. Send the request again to view its bytes."}
	}
	body, ok := a.binaryBodies.get(requestID)
	if !ok {
		return ResponseBytesResult{Error: "This response is no longer in memory. Send the request again to view its bytes."}
	}
	total := len(body.data)
	offset = min(max(offset, 0), total)
	end := min(offset+min(max(length, 0), maxResponseBytesRead), total)
	return ResponseBytesResult{Data: base64.StdEncoding.EncodeToString(body.data[offset:end]), Offset: offset, TotalBytes: total}
}
