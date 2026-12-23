package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"runtime/debug"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

const (
	brokerMaxRecords   = 10000
	brokerMaxBytes     = 16 << 20
	brokerFlushEvery   = 40 * time.Millisecond
	brokerFlushMax     = 1000
	brokerPendingMax   = 1 << 16
	brokerPendingBytes = 64 << 20
)

var errBrokerReader = errors.New("Kurlo could not read a message; see kurlo.log in Settings → Help & support")

type brokerItem[T any] struct {
	message T
	last    bool
	empty   bool
	err     error
	taken   func() error
}

type brokerCollector[T any] struct {
	ctx       context.Context
	onMessage func(T)
	emit      func([]T)
	prepare   func(*T) int
	match     *brokerMatch
	records   []T
	emitted   int
	size      int
}

func (c *brokerCollector[T]) add(message T) (bool, error) {
	size := c.prepare(&message)
	if c.match != nil && !c.match.matches(message) {
		return false, nil
	}
	if c.size+size > brokerMaxBytes {
		return false, errors.New("the messages reached the 16 MiB result limit")
	}
	c.size += size
	if c.onMessage != nil {
		if c.ctx.Err() != nil {
			return false, c.ctx.Err()
		}
		c.onMessage(message)
	}
	c.records = append(c.records, message)
	return true, nil
}

func (c *brokerCollector[T]) flush() {
	if c.emit != nil && len(c.records) > c.emitted {
		c.emit(c.records[c.emitted:])
	}
	c.emitted = len(c.records)
}

func (c *brokerCollector[T]) body() (string, int64) {
	body, _ := json.Marshal(c.records)
	return string(body), int64(len(body))
}

type brokerStop struct {
	limit    int
	duration time.Duration
	idle     bool
	end      bool
	reason   string
	timeout  bool
	match    *brokerMatch
}

func brokerStopRule(after, value, field string, timeoutMs int, attended bool, noEnd string) (brokerStop, error) {
	stop := brokerStop{limit: brokerMaxRecords, reason: defaultString(after, "records")}
	switch stop.reason {
	case "records":
		count, err := kafkaNumber(defaultString(value, "100"), "message count")
		if err != nil || count < 1 || count > brokerMaxRecords {
			return stop, fmt.Errorf("message count must be between 1 and %d", brokerMaxRecords)
		}
		stop.limit = int(count)
	case "duration", "idle":
		ms, err := kafkaNumber(value, "duration")
		if err != nil || ms < 1 {
			return stop, errors.New("the stop time must be a number of milliseconds above 0")
		}
		stop.duration, stop.idle = time.Duration(ms)*time.Millisecond, stop.reason == "idle"
	case "match":
		match, err := newBrokerMatch(field, value)
		stop.match, stop.duration = match, time.Duration(timeoutMs)*time.Millisecond
		return stop, err
	case "end":
		if noEnd != "" {
			return stop, errors.New(noEnd)
		}
		stop.end = true
	default:
		return stop, errors.New("unknown stop condition")
	}
	if !attended && stop.duration == 0 && timeoutMs > 0 {
		stop.duration, stop.idle, stop.timeout = time.Duration(timeoutMs)*time.Millisecond, true, true
	}
	return stop, nil
}

func collectMessages[T any](ctx context.Context, items <-chan brokerItem[T], stop brokerStop, collector *brokerCollector[T]) (string, error) {
	collector.match = stop.match
	var deadline <-chan time.Time
	var timer *time.Timer
	if stop.duration > 0 {
		timer = time.NewTimer(stop.duration)
		defer timer.Stop()
		deadline = timer.C
	}
	ticker := time.NewTicker(brokerFlushEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-deadline:
			if stop.match != nil {
				return "", stop.match.missing(int(stop.duration.Milliseconds()))
			}
			if stop.timeout {
				return "timeout", nil
			}
			return stop.reason, nil
		case <-ticker.C:
			collector.flush()
		case item := <-items:
			if item.err != nil {
				return "", item.err
			}
			if !item.empty {
				kept, err := collector.add(item.message)
				if err != nil {
					return "", err
				}
				if !kept {
					continue
				}
				if item.taken != nil {
					if err := item.taken(); err != nil {
						return "", err
					}
				}
				if stop.match != nil {
					return "match", nil
				}
				if stop.idle {
					timer.Reset(stop.duration)
				}
			}
			if stop.end && item.last {
				return "end", nil
			}
			if len(collector.records) >= stop.limit {
				if stop.reason != "records" {
					return "", fmt.Errorf("the messages reached the %d-message result limit", brokerMaxRecords)
				}
				return "records", nil
			}
		}
	}
}

func holdsBrokerMessages(resp model.HttpResponse) bool {
	return resp.NatsMessages || resp.AmqpMessages || resp.Connection.Protocol == "Kafka"
}

func bufferItems[M, T any](ctx context.Context, incoming <-chan M, items chan<- brokerItem[T], view func(M) (brokerItem[T], int), slow, closed error) {
	defer recoverItems(ctx, items)
	type entry struct {
		item brokerItem[T]
		size int
	}
	var queue []entry
	pending := 0
	finish := func(err error) {
		queue = append(queue, entry{item: brokerItem[T]{err: err}})
		incoming = nil
	}
	for {
		var out chan<- brokerItem[T]
		var next brokerItem[T]
		if len(queue) > 0 {
			out, next = items, queue[0].item
		}
		select {
		case <-ctx.Done():
			return
		case message, ok := <-incoming:
			if !ok {
				finish(closed)
				continue
			}
			item, size := view(message)
			queue = append(queue, entry{item, size})
			pending += size
			if len(queue) >= brokerPendingMax || pending > brokerPendingBytes {
				finish(slow)
			}
		case out <- next:
			pending -= queue[0].size
			queue[0] = entry{}
			queue = queue[1:]
		}
	}
}

func recoverItems[T any](ctx context.Context, items chan<- brokerItem[T]) {
	if r := recover(); r != nil {
		log.Printf("kurlo: message reader panicked: %v\n%s", r, debug.Stack())
		sendItem(ctx, items, brokerItem[T]{err: errBrokerReader})
	}
}

func sendItem[T any](ctx context.Context, items chan<- brokerItem[T], item brokerItem[T]) bool {
	select {
	case <-ctx.Done():
		return false
	case items <- item:
		return true
	}
}
