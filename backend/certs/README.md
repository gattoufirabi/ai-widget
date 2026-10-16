# Extra CA certificates

Only needed when a client's website omits its intermediate TLS certificate: browsers fetch it silently,
Python's crawler can't, and the crawl fails with a certificate error.

Download the intermediate certificate (PEM) the site should be serving, save it here, and point
`EXTRA_CA_FILE` at it in `.env`, e.g. `EXTRA_CA_FILE=backend/certs/<intermediate>.pem`. Verification stays
on: the intermediate still has to chain to a trusted root. The Docker image copies this folder.
