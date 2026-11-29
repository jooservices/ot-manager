// Package directory manages the people, the departments and the public holidays.
package directory

import (
	"errors"

	"github.com/jooservices/ot-manager/internal/store"
)

// ValidationError is a problem with what the user entered. Its text is shown to the user as it is.
type ValidationError string

func (e ValidationError) Error() string { return string(e) }

// IsValidation reports whether err is a ValidationError.
func IsValidation(err error) bool {
	var v ValidationError
	return errors.As(err, &v)
}

// explain turns the store's errors into messages for the user; other errors pass through.
func explain(err error, conflict, inUse string) error {
	switch {
	case errors.Is(err, store.ErrConflict):
		return ValidationError(conflict)
	case errors.Is(err, store.ErrInUse):
		return ValidationError(inUse)
	default:
		return err
	}
}
