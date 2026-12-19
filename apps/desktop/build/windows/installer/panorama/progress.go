package panorama

import (
	"os"
	"path/filepath"
	"sync/atomic"
	"time"
)

func (m model) verifyFiles(product string, size int64) int {
	fi, err := os.Stat(filepath.Join(m.path, product))
	if m.uninstall {
		if !os.IsNotExist(err) {
			return 21
		}
		if _, err := os.Stat(filepath.Join(m.path, "uninstall.exe")); !os.IsNotExist(err) {
			return 22
		}
	} else if err != nil || fi.Size() != size {
		return 13
	}
	return 0
}

type job struct {
	step    atomic.Int32
	result  chan int
	start   time.Time
	staging string
	size    int64
}

func (j *job) Write(p []byte) (int, error) {
	for _, v := range p {
		if v >= '1' && v <= '0'+byte(removingRegistration) {
			j.step.Store(int32(v - '0'))
		}
	}
	return len(p), nil
}

func (j *job) update(m *model) {
	m.elapsed = time.Since(j.start).Seconds()
	m.step = stage(j.step.Load())
	if m.uninstall {
		return
	}
	switch m.step {
	case copying:
		if f, err := os.Stat(j.staging); err == nil {
			m.percent = int(min(100, 100*f.Size()/j.size))
		}
	case shortcuts, finishing:
		m.percent = 100
	}
}
