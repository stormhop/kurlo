package script

import (
	"container/heap"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/dop251/goja"
)

const (
	LevelSeparator        = `"kurlo:next-script";`
	jsMaxTimers           = 1000
	jsMaxParallelRequests = 10
)

var (
	errScriptCancelled = errors.New("the script was cancelled with its request")
	asyncScriptHint    = regexp.MustCompile(`\b(?:setTimeout|setInterval|setImmediate|queueMicrotask|async|await|Promise|then)\b`)
	topLevelAwait      = regexp.MustCompile(`\bawait\b`)
)

func JoinLevels(parts ...string) string {
	kept := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			kept = append(kept, trimmed)
		}
	}
	return strings.Join(kept, "\n\n"+LevelSeparator+"\n\n")
}

func compileScript(src string) ([]*goja.Program, error) {
	levels := strings.Split(src, "\n"+LevelSeparator+"\n")
	waits := len(levels) > 1 && asyncScriptHint.MatchString(strings.Join(levels[:len(levels)-1], "\n"))
	if waits {
		if programs := compileLevels(levels); programs != nil {
			return programs, nil
		}
	}
	program, err := goja.Compile("script", src, false)
	if err != nil && topLevelAwait.MatchString(src) {
		if waits {
			src = strings.Join(levels, "\nawait __kurloSettled();\n")
		}
		if wrapped, wrappedErr := goja.Compile("script", wrapAsync(src), false); wrappedErr == nil {
			return []*goja.Program{wrapped}, nil
		}
	}
	return []*goja.Program{program}, err
}

func compileLevels(levels []string) []*goja.Program {
	programs := make([]*goja.Program, 0, len(levels))
	for _, level := range levels {
		program, err := goja.Compile("script", level, false)
		if err != nil {
			return nil
		}
		programs = append(programs, program)
	}
	return programs
}

func wrapAsync(src string) string {
	return "__kurloMain((async function () {" + src + "\n})());"
}

type scriptTimer struct {
	id       int64
	due      time.Time
	interval time.Duration
	repeat   bool
	run      goja.Callable
	args     []goja.Value
	index    int
}

type timerQueue []*scriptTimer

func (q timerQueue) Len() int { return len(q) }

func (q timerQueue) Less(i, j int) bool {
	if q[i].due.Equal(q[j].due) {
		return q[i].id < q[j].id
	}
	return q[i].due.Before(q[j].due)
}

func (q timerQueue) Swap(i, j int) {
	q[i], q[j] = q[j], q[i]
	q[i].index, q[j].index = i, j
}

func (q *timerQueue) Push(value any) {
	timer := value.(*scriptTimer)
	timer.index = len(*q)
	*q = append(*q, timer)
}

func (q *timerQueue) Pop() any {
	old := *q
	timer := old[len(old)-1]
	old[len(old)-1] = nil
	*q = old[:len(old)-1]
	return timer
}

type sentResult struct {
	id       int64
	response SendResponse
}

type eventLoop struct {
	vm        *goja.Runtime
	cancelled <-chan struct{}
	timeout   time.Duration
	remaining time.Duration
	busySince time.Time
	limit     time.Time

	nextID  int64
	timers  timerQueue
	byID    map[int64]*scriptTimer
	results chan sentResult
	arrived []sentResult
	waiting map[int64]goja.Callable
	slots   chan struct{}
	stopped chan struct{}
	settled []goja.Callable

	main     *goja.Promise
	rejected []*goja.Promise
}

func newEventLoop(vm *goja.Runtime, timeout time.Duration, cancelled <-chan struct{}) *eventLoop {
	loop := &eventLoop{
		vm:        vm,
		cancelled: cancelled,
		timeout:   timeout,
		remaining: timeout,
		limit:     time.Now().Add(maxScriptExecutionTimeout),
		byID:      map[int64]*scriptTimer{},
		results:   make(chan sentResult),
		waiting:   map[int64]goja.Callable{},
		slots:     make(chan struct{}, jsMaxParallelRequests),
		stopped:   make(chan struct{}),
	}
	vm.SetPromiseRejectionTracker(func(promise *goja.Promise, operation goja.PromiseRejectionOperation) {
		if operation == goja.PromiseRejectionReject {
			loop.rejected = append(loop.rejected, promise)
			return
		}
		loop.rejected = slices.DeleteFunc(loop.rejected, func(other *goja.Promise) bool { return other == promise })
	})
	return loop
}

func (l *eventLoop) timeoutMessage() string {
	return "script timed out after " + l.timeout.String()
}

func (l *eventLoop) deadline() time.Time {
	deadline := l.busySince.Add(l.remaining)
	if l.limit.Before(deadline) {
		return l.limit
	}
	return deadline
}

func (l *eventLoop) execute(task func() error) error {
	l.busySince = time.Now()
	budget := l.deadline().Sub(l.busySince)
	if budget <= 0 {
		return errors.New(l.timeoutMessage())
	}
	interrupt := time.AfterFunc(budget, func() { l.vm.Interrupt(l.timeoutMessage()) })
	err := task()
	inTime := interrupt.Stop()
	l.remaining -= time.Since(l.busySince)
	if err == nil && !inTime {
		return errors.New(l.timeoutMessage())
	}
	return err
}

func (l *eventLoop) call(function goja.Callable, args ...goja.Value) error {
	return l.execute(func() error {
		_, err := function(goja.Undefined(), args...)
		return err
	})
}

func (l *eventLoop) run(programs []*goja.Program) error {
	defer close(l.stopped)
	for _, program := range programs {
		if err := l.runProgram(program); err != nil {
			return err
		}
	}
	return nil
}

func (l *eventLoop) runProgram(program *goja.Program) error {
	err := l.execute(func() error {
		_, err := l.vm.RunProgram(program)
		return err
	})
	for err == nil {
		if l.main != nil && l.main.State() == goja.PromiseStateRejected {
			return rejectionError(l.main)
		}
		var more bool
		if more, err = l.step(); err == nil && !more {
			break
		}
	}
	if err != nil {
		return err
	}
	if len(l.rejected) > 0 {
		return rejectionError(l.rejected[0])
	}
	if l.main != nil && l.main.State() == goja.PromiseStatePending {
		return errors.New("the script stopped at an await that never finished: nothing resolves its promise")
	}
	return nil
}

func (l *eventLoop) step() (bool, error) {
	if len(l.arrived) == 0 && len(l.waiting) > 0 {
		select {
		case result := <-l.results:
			l.arrived = append(l.arrived, result)
		default:
		}
	}
	if len(l.arrived) > 0 {
		result := l.arrived[0]
		l.arrived = l.arrived[1:]
		callback, ok := l.waiting[result.id]
		if !ok {
			return true, nil
		}
		delete(l.waiting, result.id)
		return true, l.call(callback, l.vm.ToValue(sentValue(result.response)))
	}
	if len(l.timers) > 0 && !l.timers[0].due.After(time.Now()) {
		return true, l.fire(l.timers[0])
	}
	if len(l.timers) == 0 && len(l.waiting) == 0 {
		if len(l.settled) == 0 {
			return false, nil
		}
		resume := l.settled[0]
		l.settled = l.settled[1:]
		return true, l.call(resume)
	}
	return true, l.wait()
}

func (l *eventLoop) fire(timer *scriptTimer) error {
	if timer.repeat {
		timer.due = time.Now().Add(timer.interval)
		heap.Fix(&l.timers, timer.index)
	} else {
		l.clearTimer(timer.id)
	}
	return l.call(timer.run, timer.args...)
}

func (l *eventLoop) wait() error {
	limitError := fmt.Errorf("a timer was still waiting: timers can keep a script running for up to %s. Stop them with clearTimeout or clearInterval", maxScriptExecutionTimeout)
	until, expired := l.limit, limitError
	if len(l.waiting) > 0 {
		l.busySince = time.Now()
		defer func() { l.remaining -= time.Since(l.busySince) }()
		until, expired = l.deadline(), errors.New(l.timeoutMessage())
	} else if l.timers[0].due.After(l.limit) {
		return limitError
	}
	due := false
	if len(l.timers) > 0 && l.timers[0].due.Before(until) {
		until, due = l.timers[0].due, true
	}
	alarm := time.NewTimer(time.Until(until))
	defer alarm.Stop()
	select {
	case result := <-l.results:
		l.arrived = append(l.arrived, result)
	case <-alarm.C:
		if !due {
			return expired
		}
	case <-l.cancelled:
		return errScriptCancelled
	}
	return nil
}

func (l *eventLoop) function(value goja.Value) goja.Callable {
	callback, ok := goja.AssertFunction(value)
	if !ok {
		panic(l.vm.NewTypeError("a timer needs a function to call"))
	}
	return callback
}

func (l *eventLoop) startTimer(callback goja.Value, delay float64, repeat bool, args []goja.Value) int64 {
	run := l.function(callback)
	if len(l.byID) >= jsMaxTimers {
		panic(l.vm.NewTypeError(fmt.Sprintf("a script can have up to %d timers waiting", jsMaxTimers)))
	}
	if math.IsNaN(delay) || delay < 0 {
		delay = 0
	}
	if repeat && delay < 1 {
		delay = 1
	}
	interval := time.Duration(min(delay, math.MaxInt32) * float64(time.Millisecond))
	l.nextID++
	timer := &scriptTimer{id: l.nextID, due: time.Now().Add(interval), interval: interval, repeat: repeat, run: run, args: args}
	l.byID[timer.id] = timer
	heap.Push(&l.timers, timer)
	return timer.id
}

func (l *eventLoop) clearTimer(id int64) {
	if timer, ok := l.byID[id]; ok {
		heap.Remove(&l.timers, timer.index)
		delete(l.byID, id)
	}
}

func (l *eventLoop) startSend(send SendFunc, request SendRequest, callback goja.Callable) int64 {
	l.nextID++
	id := l.nextID
	l.waiting[id] = callback
	request.Deadline, request.ScriptTimeout = l.deadline(), l.timeout
	go func() {
		select {
		case l.slots <- struct{}{}:
		case <-l.stopped:
			return
		}
		response := send(request)
		<-l.slots
		select {
		case l.results <- sentResult{id: id, response: response}:
		case <-l.stopped:
		}
	}()
	return id
}

func (l *eventLoop) finishSend(id int64) map[string]any {
	delete(l.waiting, id)
	for index, result := range l.arrived {
		if result.id == id {
			l.arrived = slices.Delete(l.arrived, index, index+1)
			return sentValue(result.response)
		}
	}
	alarm := time.NewTimer(time.Until(l.deadline()))
	defer alarm.Stop()
	for {
		select {
		case result := <-l.results:
			if result.id == id {
				return sentValue(result.response)
			}
			l.arrived = append(l.arrived, result)
		case <-alarm.C:
			return sentValue(SendResponse{Error: l.timeoutMessage()})
		case <-l.cancelled:
			return sentValue(SendResponse{Error: errScriptCancelled.Error()})
		}
	}
}

func sentValue(response SendResponse) map[string]any {
	return map[string]any{
		"code":         response.StatusCode,
		"status":       response.Status,
		"body":         response.Body,
		"responseTime": response.DurationMs,
		"size":         response.Size,
		"headers":      response.Headers,
		"error":        response.Error,
		"skipped":      response.Skipped,
		"notes":        response.Notes,
	}
}

func rejectionError(promise *goja.Promise) error {
	reason := promise.Result()
	if object, ok := reason.(*goja.Object); ok {
		if message := object.Get("message"); message != nil && !goja.IsUndefined(message) {
			name := "Error"
			if value := object.Get("name"); value != nil && !goja.IsUndefined(value) {
				name = value.String()
			}
			return errors.New(name + ": " + message.String())
		}
	}
	if reason == nil {
		return errors.New("undefined")
	}
	return errors.New(reason.String())
}
