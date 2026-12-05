package api

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/TeemoSun/mihomo-deck/internal/database"
	"github.com/TeemoSun/mihomo-deck/internal/mihomo"
)

/*
 * Group delay-test sessions (critique F12/F43): "test all groups" runs under a
 * bounded, cancellable server-side session that streams progress over the live
 * WebSocket instead of N unbounded proxy calls. Sessions die with their HTTP
 * request context, so a deck restart also cleans up.
 */

const (
	groupTestConcurrency = 3
	groupTestMaxGroups   = 64
)

// grouptestRequest is the POST body for /api/mihomo/group-delay/session.
type grouptestRequest struct {
	Groups []string `json:"groups"`
	URL    string   `json:"url,omitempty"`
}

// grouptestProgress is the WS event payload for type "grouptest".
// done/failed are always serialized (never omitempty) so thin clients can
// index them without undefined guards.
type grouptestProgress struct {
	Active  bool           `json:"active"`
	Running string         `json:"running,omitempty"`
	Done    []string       `json:"done"`
	Failed  []string       `json:"failed"`
	Total   int            `json:"total"`
	Err     string         `json:"error,omitempty"`
	Results map[string]any `json:"results,omitempty"`
}

type grouptestSession struct {
	id     int64
	ctx    context.Context
	cancel context.CancelFunc
}

func (s *Server) startGroupTestSession(w http.ResponseWriter, r *http.Request) {
	var body grouptestRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil || len(body.Groups) == 0 {
		fail(w, http.StatusBadRequest)
		return
	}
	if len(body.Groups) > groupTestMaxGroups {
		writeJSONError(w, http.StatusBadRequest, "一次最多测速 64 个策略组", nil)
		return
	}
	p := s.collector.Preferences()
	testURL := body.URL
	if testURL == "" {
		testURL = p.DelayTestURL
	}
	if !mihomo.ValidDelayTestURL(testURL) {
		fail(w, http.StatusBadRequest)
		return
	}
	timeout := p.DelayTestTimeout
	if n, e := strconv.Atoi(r.URL.Query().Get("timeout")); e == nil && n > 0 && n <= 60000 {
		timeout = n
	}

	s.groupTestMu.Lock()
	if s.groupTest != nil {
		s.groupTestMu.Unlock()
		writeJSONError(w, http.StatusConflict, "已有测速任务进行中，请先取消或等待完成", map[string]any{"active": true})
		return
	}
	// The session must NOT derive from the request context: the handler returns
	// as soon as the response is written, which would cancel the whole test.
	// It lives for the process lifetime and ends via explicit cancel or exit.
	ctx, cancel := context.WithCancel(context.Background())
	session := &grouptestSession{id: time.Now().UnixNano(), ctx: ctx, cancel: cancel}
	s.groupTest = session
	s.groupTestMu.Unlock()

	// Failure paths below must clear the session slot.
	release := func() {
		s.groupTestMu.Lock()
		if s.groupTest == session {
			s.groupTest = nil
		}
		s.groupTestMu.Unlock()
		cancel()
	}

	progress := func(active bool, running string, done, failed []string, total int, results map[string]any, errMsg string) {
		s.collector.Broadcast("grouptest", grouptestProgress{
			Active: active, Running: running, Done: done, Failed: failed,
			Total: total, Results: results, Err: errMsg,
		})
	}

	go func() {
		defer release()
		sem := make(chan struct{}, groupTestConcurrency)
		var wg sync.WaitGroup
		var mu sync.Mutex
		doneGroups := []string{}
		failedGroups := []string{}
		results := map[string]int64{}
		client := s.client

		for _, group := range body.Groups {
			select {
			case <-ctx.Done():
			default:
			}
			if ctx.Err() != nil {
				break
			}
			wg.Add(1)
			sem <- struct{}{}
			go func(group string) {
				defer wg.Done()
				defer func() { <-sem }()
				data, err := client.TestGroupDelay(ctx, group, testURL, timeout)
				mu.Lock()
				defer mu.Unlock()
				if err != nil {
					if ctx.Err() == nil {
						failedGroups = append(failedGroups, group)
					}
					return
				}
				var delays map[string]int64
				if json.Unmarshal(data, &delays) == nil {
					var records []database.DelayRecord
					for node, delay := range delays {
						results[node] = delay
						records = append(records, database.DelayRecord{
							ProxyName: node, GroupName: group, TestURL: testURL,
							DelayMS: delay, OK: delay > 0, Source: "manual", TestedAt: time.Now().Unix(),
						})
					}
					if len(records) > 0 {
						_ = database.InsertDelays(s.db, records)
					}
				}
				doneGroups = append(doneGroups, group)
			}(group)
			mu.Lock()
			currentDone := append([]string{}, doneGroups...)
			currentFailed := append([]string{}, failedGroups...)
			mu.Unlock()
			progress(true, group, currentDone, currentFailed, len(body.Groups), nil, "")
		}
		wg.Wait()

		mu.Lock()
		cancelled := ctx.Err() != nil
		final := grouptestProgress{
			Active: false, Done: doneGroups, Failed: failedGroups,
			Total: len(body.Groups),
		}
		if !cancelled {
			final.Results = map[string]any{"delays": results}
		}
		if cancelled {
			final.Err = "已取消"
		} else if len(failedGroups) > 0 {
			final.Err = "部分策略组测速失败"
		}
		mu.Unlock()
		progress(false, "", final.Done, final.Failed, final.Total, final.Results, final.Err)
	}()

	write(w, map[string]any{"started": true, "total": len(body.Groups)})
}

func (s *Server) cancelGroupTestSession(w http.ResponseWriter, r *http.Request) {
	s.groupTestMu.Lock()
	session := s.groupTest
	if session != nil {
		s.groupTest = nil
	}
	s.groupTestMu.Unlock()
	if session == nil {
		writeJSONError(w, http.StatusConflict, "当前没有进行中的测速任务", nil)
		return
	}
	session.cancel()
	write(w, map[string]any{"cancelled": true})
}
