GO ?= go
GOBIN := $(shell $(GO) env GOPATH)/bin

.PHONY: build test vet lint cover branch no-suppress ci

## build compiles every package.
build:
	$(GO) build ./...

## test runs the unit tests.
test:
	$(GO) test ./...

## vet reports suspicious constructs.
vet:
	$(GO) vet ./...

## lint runs golangci-lint (complexity 10, duplication, unused code).
lint:
	$(GOBIN)/golangci-lint run

## cover fails below 100% statement coverage.
cover:
	$(GO) test ./... -coverprofile=coverage.out
	@$(GO) tool cover -func=coverage.out | awk '/total:/ { gsub("%","",$$3); if ($$3+0 < 100) { print "statement coverage " $$3 "% is below 100%"; exit 1 } else { print "statement coverage 100%" } }'

## branch fails below 100% condition coverage (gobco).
branch:
	@set -e; for d in $$($(GO) list -f '{{.Dir}}' ./...); do rel=./$${d#$(CURDIR)/}; out=$$($(GOBIN)/gobco $$rel 2>&1); echo "$$rel: $$(echo "$$out" | tail -1)"; echo "$$out" | grep -q "Condition coverage: \([0-9]*\)/\1$$" || { echo "branch coverage below 100% in $$rel"; exit 1; }; done

## no-suppress forbids lint suppression comments.
no-suppress:
	@! grep -R --include='*.go' -n "nolint" . || { echo "suppression comments are not allowed"; exit 1; }

## ci runs every gate.
ci: vet build lint no-suppress cover branch
