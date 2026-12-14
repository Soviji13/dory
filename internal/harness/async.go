package harness

import "context"

// AsyncQuestion is a question the harness asked without stopping its turn.
// Unlike RequestOpened it does not make the thread wait.
type AsyncQuestion struct {
	// ItemID is the adapter's message id, which the card replaces; SourceItemID
	// is the harness's own id of the item.
	ItemID, SourceItemID string
	ProviderTurnID       string
	Questions            []Question
	Meta                 ItemMeta
}

func (AsyncQuestion) isEvent() {}

// InputAdmitted says the provider took the input of the turn. An adapter only
// needs it when nothing else it emits proves it soon enough.
type InputAdmitted struct{}

func (InputAdmitted) isEvent() {}

// AsyncAnswer is the answer to an asynchronous question, sent into the turn
// that asked it.
type AsyncAnswer struct {
	DeliveryID string
	// Native says the question was asked by the harness itself; SourceItemID
	// and ProviderTurnID are only set then.
	Native                       bool
	SourceItemID, ProviderTurnID string
	// Questions hold their answers in Question.Answer.
	Questions []Question
	// Text is the answer written as a message of the user.
	Text string
}

// DeliveryStatus says what happened to an AsyncAnswer.
type DeliveryStatus int

const (
	// DeliveryUnknown: it may have been sent and no acknowledgement came. It
	// is never sent again on its own.
	DeliveryUnknown DeliveryStatus = iota
	// DeliveryAdmitted: the harness acknowledged it for the running turn.
	DeliveryAdmitted
	// DeliveryNotAdmitted: it was certainly not consumed, so another way may
	// carry it.
	DeliveryNotAdmitted
	// DeliveryRejected: the harness refused it for good.
	DeliveryRejected
)

// AsyncAnswerReceiver is implemented by sessions that can take input while
// their turn runs. A session without it gets the answer as the next turn.
type AsyncAnswerReceiver interface {
	DeliverAsyncAnswer(context.Context, AsyncAnswer) DeliveryStatus
}
