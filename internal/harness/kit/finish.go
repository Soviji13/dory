package kit

import (
	"context"
	"io"
	"os/exec"
	"time"
)

// exitGrace is how long a query process may take to end on its own.
var exitGrace = 5 * time.Second

// finishQuery ends a query process by closing its stdin and kills it only
// after exitGrace: it may be saving credentials it has just renewed.
func finishQuery(cmd *exec.Cmd, in io.Closer, out io.Reader, cancel context.CancelFunc) {
	in.Close()
	timer := time.AfterFunc(exitGrace, cancel)
	defer timer.Stop()
	_, _ = io.Copy(io.Discard, out)
	_ = cmd.Wait()
	cancel()
}
