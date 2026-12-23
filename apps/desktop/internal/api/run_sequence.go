package api

import "fmt"

const runnerMaxStepsPerIteration = 10000

func runnerNextIndex(requests []cliSavedRequest, current int, next *string) (int, string) {
	if next == nil {
		return current + 1, ""
	}
	if *next == "" {
		return len(requests), ""
	}
	for i, req := range requests {
		if req.ID == *next {
			return i, ""
		}
	}
	for i, req := range requests {
		if req.Name == *next {
			return i, ""
		}
	}
	return len(requests), fmt.Sprintf("setNextRequest: no request named %q in this run", *next)
}

func walkRunIteration(requests []cliSavedRequest, send func(cliSavedRequest) (cliRunResult, bool), emit func(cliRunResult) bool) bool {
	limit := max(runnerMaxStepsPerIteration, len(requests))
	for index, steps := 0, 0; index < len(requests); {
		result, ok := send(requests[index])
		if !ok {
			return false
		}
		result.judgeStatus()
		steps++
		next, problem := runnerNextIndex(requests, index, result.next)
		if problem == "" && next < len(requests) && steps >= limit {
			problem = fmt.Sprintf("setNextRequest: stopped the iteration after %d requests", steps)
			next = len(requests)
		}
		if problem != "" {
			result.Error = joinRunError(result.Error, problem)
		}
		if !emit(result) {
			return false
		}
		index = next
	}
	return true
}

func joinRunError(current, problem string) string {
	if current == "" {
		return problem
	}
	return current + "; " + problem
}
