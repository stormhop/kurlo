package api

import (
	"iter"
	"os"
	"strings"
)

type diskPathSet struct {
	paths  iter.Seq[string]
	folded map[string][]string
}

func (s *diskPathSet) hasAlias(path string) bool {
	if s.folded == nil {
		s.folded = map[string][]string{}
		for listed := range s.paths {
			key := strings.ToLower(listed)
			s.folded[key] = append(s.folded[key], listed)
		}
	}
	candidates := s.folded[strings.ToLower(path)]
	if len(candidates) == 0 {
		return false
	}
	info, err := os.Lstat(path)
	if err != nil {
		return false
	}
	for _, candidate := range candidates {
		if other, err := os.Lstat(candidate); err == nil && os.SameFile(info, other) {
			return true
		}
	}
	return false
}
