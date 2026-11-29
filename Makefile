GO ?= go
GOBIN := $(shell $(GO) env GOPATH)/bin
# Hand-written packages only: the sqlc output in internal/store/sqlcgen is generated and never edited,
# and cmd/ot-manager only connects internal/launcher to the operating system.
PKGS := $(shell $(GO) list ./... | grep -v -e /sqlcgen -e /cmd/)

.PHONY: build test vet lint generate cover branch no-suppress ci ui binary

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

## generate regenerates the sqlc code from internal/store/schema and queries.sql.
generate:
	cd internal/store && $(GOBIN)/sqlc generate

## cover fails below 100% statement coverage.
cover:
	$(GO) test $(PKGS) -coverprofile=coverage.out
	@$(GO) tool cover -func=coverage.out | awk '/total:/ { gsub("%","",$$3); if ($$3+0 < 100) { print "statement coverage " $$3 "% is below 100%"; exit 1 } else { print "statement coverage 100%" } }'

## branch fails below 100% condition coverage (gobco).
branch:
	@set -e; for d in $$($(GO) list -f '{{.Dir}}' $(PKGS)); do rel=./$${d#$(CURDIR)/}; out=$$($(GOBIN)/gobco $$rel 2>&1); echo "$$rel: $$(echo "$$out" | tail -1)"; echo "$$out" | grep -q "Condition coverage: \([0-9]*\)/\1$$" || { echo "branch coverage below 100% in $$rel"; exit 1; }; done

## no-suppress forbids lint suppression comments.
no-suppress:
	@! grep -R --include='*.go' -n "nolint" . || { echo "suppression comments are not allowed"; exit 1; }

## ci runs every gate.
ci: vet build lint no-suppress cover branch

## ui builds the user interface into internal/web/dist, where the Go build embeds it.
ui:
	rm -rf internal/web/dist/assets internal/web/dist/index.html
	cd web && npm ci && npm run build

## binary builds the application for this machine with the interface embedded.
binary: ui
	$(GO) build -trimpath -ldflags "-s -w -X main.version=$${VERSION:-dev}" -o ot-manager ./cmd/ot-manager
