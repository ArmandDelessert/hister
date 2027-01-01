// SPDX-License-Identifier: AGPL-3.0-or-later

package crawler

import (
	"context"
	"errors"
	"net/netip"
	"net/url"
	"testing"
)

func TestValidateExcludeCIDRs(t *testing.T) {
	for _, tc := range []struct {
		name, host string
		omit       bool
		want       URLStatus
		calls      int
	}{
		{"mixed answers", "mixed.example", false, URLSkip, 1},
		{"matching literal", "[2001:db8::1]:80", false, URLSkip, 0},
		{"allowed literal", "192.0.2.1", false, URLAllow, 0},
		{"lookup error", "missing.example", false, URLAllow, 1},
		{"no exclusions", "mixed.example", true, URLAllow, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rules := &ValidatorRules{MaxLinks: 1}
			if !tc.omit {
				rules.ExcludeCIDRs = []netip.Prefix{netip.MustParsePrefix("2001:db8::/32")}
			}
			v, err := NewValidator(rules)
			if err != nil {
				t.Fatal(err)
			}
			ctx := t.Context()
			calls := 0
			v.lookupNetIP = func(got context.Context, network, host string) ([]netip.Addr, error) {
				calls++
				if got != ctx || network != "ip" || host != tc.host {
					t.Fatalf("unexpected lookup for %s on %s", host, network)
				}
				if host == "missing.example" {
					return nil, errors.New("lookup failed")
				}
				return []netip.Addr{netip.MustParseAddr("192.0.2.1"), netip.MustParseAddr("2001:db8::1")}, nil
			}
			if got := v.validate(ctx, &url.URL{Scheme: "http", Host: tc.host}, 0); got != tc.want || calls != tc.calls {
				t.Fatalf("status %v, lookups %d; want %v, %d", got, calls, tc.want, tc.calls)
			}
			if tc.want == URLSkip {
				if got := v.validate(ctx, &url.URL{Scheme: "http", Host: "192.0.2.1"}, 0); got != URLAllow {
					t.Fatalf("status after skip = %v, want URLAllow", got)
				}
			}
		})
	}
}
