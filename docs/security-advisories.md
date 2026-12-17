# Known security advisories

This page lists dependency advisories that DeskWatch knows about, has assessed and currently accepts. They are
ignored in [`audit.yml`](../.github/workflows/audit.yml) and [`deny.toml`](../deny.toml), and both point here. Report
a real vulnerability in DeskWatch itself through [SECURITY.md](../SECURITY.md).

Last assessed: DeskWatch 1.1.0, `rumqttc` 0.25.1 (the newest release at that time).

## rustls-webpki 0.102.8 (via rumqttc)

Advisories: RUSTSEC-2026-0049, RUSTSEC-2026-0098, RUSTSEC-2026-0099, RUSTSEC-2026-0104, RUSTSEC-2026-0382.

`rumqttc` 0.25.1 depends on `rustls-webpki` 0.102.8. A scanner such as Trivy therefore reports it, and the
highest rated finding only applies when certificate revocation list (CRL) checking is enabled.

Why the practical risk is low:

- `rumqttc` uses this old `rustls-webpki` only for an error type (`webpki::Error` in `src/tls.rs`). It does not
  call it to verify certificates.
- The MQTT TLS connection is built with `rustls::ClientConfig::builder().with_root_certificates(..)`. The
  certificate checks then run in `rustls` 0.23, which uses `rustls-webpki` 0.103.16, a version with these fixes.
  `cargo tree -i rustls-webpki@0.103.16` shows `rustls` and `tokio-rustls` as its users.
- Neither DeskWatch nor `rumqttc` turns on CRL or revocation checking. There is no code that loads or passes a
  CRL, so the CRL specific advisory cannot be reached.
- The code path is only used when `mqtt.tls = true`. Without MQTT, or with plain MQTT, it is not used at all.

What blocks removal: a new `rumqttc` release that moves to `rustls-webpki` 0.103 or newer. When that is released,
update `rumqttc`, delete the ignores in `audit.yml` and `deny.toml`, and remove this section.

You can check this yourself:

```sh
cargo tree -i rustls-webpki@0.102.8   # only rumqttc
cargo tree -i rustls-webpki@0.103.16  # rustls, tokio-rustls, axum-server, reqwest
```

## Informational notices: ring 0.17.14 and rustls-pemfile 2.2.0

Advisories: RUSTSEC-2025-0007 (`ring`) and RUSTSEC-2025-0134 (`rustls-pemfile`).

These are maintenance notices, not vulnerabilities. A scanner may still list them. When this note was written,
RUSTSEC-2025-0007 was marked as withdrawn in the RustSec database and RUSTSEC-2025-0134 was not reported by
`cargo deny`, so `deny.toml` has no ignore for them.

- `ring` is used by the TLS stack and by certificate generation in tests. No exploitable issue is known.
- `rustls-pemfile` is used by `rumqttc` to read the CA and client certificate PEM files that the administrator
  supplies. It does not parse data from the network. It goes away when `rumqttc` moves to the PEM support in
  `rustls-pki-types`.

Both are handled by the normal dependency updates.
