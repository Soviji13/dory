//go:build !windows

package app

func listDrives() []string { return nil }

func normalizeFolderDir(dir string) string { return dir }
