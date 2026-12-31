package api

import (
	"encoding/base64"
	"sync"
	"unicode/utf8"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const binaryResponseCacheSize = 4
const binaryResponseCacheBytes = 128 * 1024 * 1024
const pagedResponseThreshold = 4 * 1024 * 1024
const pagedResponsePageBytes = 512 * 1024
const pagedTextCacheSize = 4
const pagedTextCacheBytes = 128 * 1024 * 1024

type binaryResponseCache struct {
	mu     sync.Mutex
	order  []string
	bodies map[string]binaryResponseBody
	bytes  int
}

type binaryResponseBody struct {
	data    []byte
	headers []model.KeyValue
}

func newBinaryResponseCache() *binaryResponseCache {
	return &binaryResponseCache{bodies: map[string]binaryResponseBody{}}
}

func (c *binaryResponseCache) put(requestID string, body binaryResponseBody) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if _, exists := c.bodies[requestID]; exists {
		c.bytes -= len(c.bodies[requestID].data)
		for i, id := range c.order {
			if id == requestID {
				c.order = append(c.order[:i], c.order[i+1:]...)
				break
			}
		}
	}
	c.bodies[requestID] = body
	c.bytes += len(body.data)
	c.order = append(c.order, requestID)
	for len(c.order) > binaryResponseCacheSize || c.bytes > binaryResponseCacheBytes {
		c.bytes -= len(c.bodies[c.order[0]].data)
		delete(c.bodies, c.order[0])
		c.order = c.order[1:]
	}
}

func (c *binaryResponseCache) drop(requestID string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	cached, exists := c.bodies[requestID]
	if !exists {
		return
	}
	delete(c.bodies, requestID)
	c.bytes -= len(cached.data)
	for i, id := range c.order {
		if id == requestID {
			c.order = append(c.order[:i], c.order[i+1:]...)
			break
		}
	}
}

func (c *binaryResponseCache) get(requestID string) (binaryResponseBody, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	body, ok := c.bodies[requestID]
	if ok {
		for i, id := range c.order {
			if id == requestID {
				c.order = append(c.order[:i], c.order[i+1:]...)
				break
			}
		}
		c.order = append(c.order, requestID)
	}
	return body, ok
}

func (a *App) keepBinaryBodyOutOfTheWindow(requestID string, resp model.HttpResponse) model.HttpResponse {
	if a.binaryBodies == nil {
		return resp
	}
	if !resp.BodyIsBinary || requestID == "" {
		a.binaryBodies.drop(requestID)
		return resp
	}
	a.binaryBodies.put(requestID, binaryResponseBody{data: []byte(resp.Body), headers: resp.Headers})
	resp.Body = ""
	resp.BodyOmitted = true
	return resp
}

type pagedTextResponseBody struct {
	text    string
	headers []model.KeyValue
}

type pagedTextResponseCache struct {
	mu     sync.Mutex
	order  []string
	bodies map[string]pagedTextResponseBody
	bytes  int
}

func newPagedTextResponseCache() *pagedTextResponseCache {
	return &pagedTextResponseCache{bodies: map[string]pagedTextResponseBody{}}
}

func (c *pagedTextResponseCache) put(requestID string, body pagedTextResponseBody) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if prev, exists := c.bodies[requestID]; exists {
		c.bytes -= len(prev.text)
		for i, id := range c.order {
			if id == requestID {
				c.order = append(c.order[:i], c.order[i+1:]...)
				break
			}
		}
	}
	c.bodies[requestID] = body
	c.bytes += len(body.text)
	c.order = append(c.order, requestID)
	for len(c.order) > pagedTextCacheSize || (c.bytes > pagedTextCacheBytes && len(c.order) > 1) {
		c.bytes -= len(c.bodies[c.order[0]].text)
		delete(c.bodies, c.order[0])
		c.order = c.order[1:]
	}
}

func (c *pagedTextResponseCache) drop(requestID string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	cached, exists := c.bodies[requestID]
	if !exists {
		return
	}
	delete(c.bodies, requestID)
	c.bytes -= len(cached.text)
	for i, id := range c.order {
		if id == requestID {
			c.order = append(c.order[:i], c.order[i+1:]...)
			break
		}
	}
}

func (c *pagedTextResponseCache) get(requestID string) (pagedTextResponseBody, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	body, ok := c.bodies[requestID]
	if ok {
		for i, id := range c.order {
			if id == requestID {
				c.order = append(c.order[:i], c.order[i+1:]...)
				break
			}
		}
		c.order = append(c.order, requestID)
	}
	return body, ok
}

func alignUTF8Start(text string, offset int) int {
	if offset <= 0 {
		return 0
	}
	if offset >= len(text) {
		return len(text)
	}
	for offset < len(text) && !utf8.RuneStart(text[offset]) {
		offset++
	}
	return offset
}

func pagedTextPageSlice(text string, page int, pageSize int) (string, int, int) {
	if pageSize <= 0 {
		pageSize = pagedResponsePageBytes
	}
	total := len(text)
	pageCount := (total + pageSize - 1) / pageSize
	if pageCount < 1 {
		pageCount = 1
	}
	if page < 0 {
		page = 0
	}
	if page >= pageCount {
		page = pageCount - 1
	}
	start := alignUTF8Start(text, page*pageSize)
	end := alignUTF8Start(text, (page+1)*pageSize)
	if end < start {
		end = start
	}
	return text[start:end], page, pageCount
}

func (a *App) keepLargeBodyOutOfTheWindow(requestID string, resp model.HttpResponse) model.HttpResponse {
	resp = a.keepBinaryBodyOutOfTheWindow(requestID, resp)
	if a.pagedTextBodies == nil {
		return resp
	}
	if resp.BodyIsBinary || requestID == "" || len(resp.Body) <= pagedResponseThreshold || holdsBrokerMessages(resp) {
		a.pagedTextBodies.drop(requestID)
		return resp
	}
	full := resp.Body
	a.pagedTextBodies.put(requestID, pagedTextResponseBody{text: full, headers: resp.Headers})
	firstPage, _, _ := pagedTextPageSlice(full, 0, pagedResponsePageBytes)
	resp.Body = firstPage
	resp.BodyPaged = true
	resp.BodyTotalBytes = int64(len(full))
	return resp
}

type ResponseBodyPageResult struct {
	Body       string `json:"body"`
	Page       int    `json:"page"`
	PageCount  int    `json:"pageCount"`
	TotalBytes int64  `json:"totalBytes"`
	Error      string `json:"error,omitempty"`
}

func (a *App) ReadResponseBodyPage(requestID string, page int, pageSize int) ResponseBodyPageResult {
	if a.pagedTextBodies == nil || requestID == "" {
		return ResponseBodyPageResult{Error: "This response is no longer in memory. Send the request again to view other pages."}
	}
	cached, ok := a.pagedTextBodies.get(requestID)
	if !ok {
		return ResponseBodyPageResult{Error: "This response is no longer in memory. Send the request again to view other pages."}
	}
	slice, clampedPage, pageCount := pagedTextPageSlice(cached.text, page, pageSize)
	return ResponseBodyPageResult{
		Body:       slice,
		Page:       clampedPage,
		PageCount:  pageCount,
		TotalBytes: int64(len(cached.text)),
	}
}

func (a *App) CopyPagedResponseBody(requestID string) SaveResponseBodyResult {
	if a.pagedTextBodies == nil || requestID == "" {
		return SaveResponseBodyResult{Error: "This response is no longer in memory. Send the request again to copy it."}
	}
	cached, ok := a.pagedTextBodies.get(requestID)
	if !ok {
		return SaveResponseBodyResult{Error: "This response is no longer in memory. Send the request again to copy it."}
	}
	if a.ctx == nil {
		return SaveResponseBodyResult{}
	}
	if err := runtime.ClipboardSetText(a.ctx, cached.text); err != nil {
		return SaveResponseBodyResult{Error: "failed to copy response body: " + err.Error()}
	}
	return SaveResponseBodyResult{}
}

type SaveResponseBodyResult struct {
	SavedPath string `json:"savedPath"`
	Error     string `json:"error,omitempty"`
}

func (a *App) SaveResponseBody(requestID string, defaultName string) SaveResponseBodyResult {
	var data []byte
	var headers []model.KeyValue
	ok := false
	if a.binaryBodies != nil {
		if body, found := a.binaryBodies.get(requestID); found {
			data = body.data
			headers = body.headers
			ok = true
		}
	}
	if !ok && a.pagedTextBodies != nil {
		if body, found := a.pagedTextBodies.get(requestID); found {
			data = []byte(body.text)
			headers = body.headers
			ok = true
		}
	}
	if !ok {
		return SaveResponseBodyResult{Error: "This response is no longer in memory. Send the request again to save it."}
	}
	if a.ctx == nil {
		return SaveResponseBodyResult{}
	}
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		DefaultFilename: downloadFilename(defaultName, headers),
		Title:           "Save response",
	})
	if err != nil || path == "" {
		return SaveResponseBodyResult{}
	}
	if err := writeResponseBodyFile(path, data); err != nil {
		return SaveResponseBodyResult{Error: "failed to save response body: " + err.Error()}
	}
	return SaveResponseBodyResult{SavedPath: path}
}

func (a *App) SaveBase64File(defaultName string, content string) SaveResponseBodyResult {
	data, err := base64.StdEncoding.DecodeString(content)
	if err != nil {
		return SaveResponseBodyResult{Error: "failed to decode the image: " + err.Error()}
	}
	if a.ctx == nil {
		return SaveResponseBodyResult{}
	}
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		DefaultFilename: defaultName,
		Title:           "Save image",
	})
	if err != nil || path == "" {
		return SaveResponseBodyResult{}
	}
	if err := writeResponseBodyFile(path, data); err != nil {
		return SaveResponseBodyResult{Error: "failed to save the image: " + err.Error()}
	}
	return SaveResponseBodyResult{SavedPath: path}
}

func writeResponseBodyFile(path string, data []byte) error {
	sink, err := newResponseDownloadSink(path, nil)
	if err != nil {
		return err
	}
	if _, err := sink.writer.Write(data); err != nil {
		sink.abort()
		return err
	}
	if err := sink.commit(); err != nil {
		sink.abort()
		return err
	}
	return nil
}
