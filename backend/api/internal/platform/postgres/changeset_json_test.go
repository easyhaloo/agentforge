package postgres

import (
	"context"
	"encoding/json"
	"os"
	"strconv"
	"testing"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
)

// The OpenAPI contract declares these five changeset properties as required
// arrays, so null is never a valid value for any of them.
var changesetJSONFields = []string{"revisions", "evaluations", "evidence", "reviews", "audit"}

// newChangesetJSONStore opens the configured database and creates a scratch
// organization. The organization is deleted when the test ends; its changesets
// go with it (delivery_changesets.organization_id is ON DELETE CASCADE).
func newChangesetJSONStore(t *testing.T) (*Store, string) {
	t.Helper()
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		t.Skip("DATABASE_URL is not configured")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	store, err := Open(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	organizationID := "nulls-org-" + strconv.FormatInt(time.Now().UnixNano(), 10)
	if _, err := store.pool.Exec(ctx, "INSERT INTO organizations (id, name) VALUES ($1, $1)", organizationID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cancelCleanup := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancelCleanup()
		if _, err := store.pool.Exec(cleanupCtx, "DELETE FROM organizations WHERE id = $1", organizationID); err != nil {
			t.Errorf("delete scratch organization %s: %v", organizationID, err)
		}
	})
	return store, organizationID
}

// requireChangesetJSONArrays fails for every contract-required field that is
// not a real JSON array (null and absent both fail) or that has the wrong
// number of elements. wantLengths follows the order of changesetJSONFields.
func requireChangesetJSONArrays(t *testing.T, step string, object map[string]any, raw string, wantLengths [5]int) {
	t.Helper()
	failed := false
	for i, field := range changesetJSONFields {
		value, present := object[field]
		if !present {
			t.Errorf("%s: %s: key is absent, want a JSON array", step, field)
			failed = true
			continue
		}
		array, ok := value.([]any)
		if !ok {
			t.Errorf("%s: %s: got %T(%v), want a JSON array", step, field, value, value)
			failed = true
			continue
		}
		if len(array) != wantLengths[i] {
			t.Errorf("%s: %s: got %d elements, want %d", step, field, len(array), wantLengths[i])
			failed = true
		}
	}
	if failed {
		t.Logf("%s: JSON was %s", step, raw)
	}
}

func marshalledChangesetObject(t *testing.T, changeset *delivery.Changeset) (map[string]any, string) {
	t.Helper()
	raw, err := json.Marshal(changeset)
	if err != nil {
		t.Fatal(err)
	}
	var object map[string]any
	if err := json.Unmarshal(raw, &object); err != nil {
		t.Fatalf("decode %s: %v", raw, err)
	}
	return object, string(raw)
}

func TestStoreReturnsEmptyChangesetJSONArrays(t *testing.T) {
	store, organizationID := newChangesetJSONStore(t)
	ctx := context.Background()
	now := time.Now().UTC()

	changeset, err := delivery.NewChangeset("nulls-created", "team/repo", "Fresh", "author", now)
	if err != nil {
		t.Fatal(err)
	}
	created, err := store.Create(ctx, organizationID, changeset)
	if err != nil {
		t.Fatal(err)
	}
	check := func(step string, lengths [5]int) {
		t.Helper()
		stored, err := store.Get(ctx, organizationID, changeset.ID)
		if err != nil {
			t.Fatal(err)
		}
		object, raw := marshalledChangesetObject(t, stored.Changeset)
		requireChangesetJSONArrays(t, step, object, raw, lengths)
	}
	check("after Create", [5]int{0, 0, 0, 0, 1})

	if err := changeset.AddRevision("rev-1", "feature", "author", now); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Update(ctx, organizationID, changeset, created.Version); err != nil {
		t.Fatal(err)
	}
	check("after Update", [5]int{1, 0, 0, 0, 2})
}
