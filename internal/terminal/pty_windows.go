//go:build windows

package terminal

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"

	gopty "github.com/aymanbagabas/go-pty"

	"github.com/migueel15/dory/internal/cmdexec"
)

const enter = "\r"

// start runs pwsh, or Windows PowerShell, or %COMSPEC%, in cwd on a ConPTY.
func start(cwd string, env []string, cols, rows int) (PTY, error) {
	shell := ""
	var args []string
	for _, name := range []string{"pwsh.exe", "powershell.exe"} {
		path, err := exec.LookPath(name)
		if err != nil || isWindowsAppsAlias(path) {
			continue
		}
		shell = path
		args = []string{"-NoLogo"}
		break
	}
	if shell == "" {
		if comspec := os.Getenv("COMSPEC"); comspec != "" {
			shell = comspec
		} else if path, err := exec.LookPath("cmd.exe"); err == nil {
			shell = path
		} else if root := os.Getenv("SystemRoot"); root != "" {
			shell = filepath.Join(root, "System32", "cmd.exe")
		} else {
			shell = "cmd.exe"
		}
	}
	return launch(shell, args, cwd, env, cols, rows, killTree)
}

// isWindowsAppsAlias reports whether path points to a Microsoft Store App
// Execution Alias, which can flash a Store dialog instead of starting a shell.
func isWindowsAppsAlias(path string) bool {
	return strings.Contains(strings.ToLower(filepath.Clean(path)), `\windowsapps\`)
}

// killTree ends the shell and every process it started.
func killTree(p *os.Process)    { _ = cmdexec.KillTree(p) }
func killProgram(p *os.Process) { killTree(p) }

// Reuse the batch wrapper for existing npm shims, keeping the PTY attached.
func prepareProgram(cmd *gopty.Cmd, name string, args []string) {
	wrapped := cmdexec.Command(name, args...)
	if wrapped.SysProcAttr != nil && wrapped.SysProcAttr.CmdLine != "" {
		cmd.Path, cmd.Args = wrapped.Path, wrapped.Args
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: wrapped.SysProcAttr.CmdLine}
	}
}
