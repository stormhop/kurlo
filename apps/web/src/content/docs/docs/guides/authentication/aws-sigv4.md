---
title: "AWS Signature v4"
description: "Sign requests with AWS credentials, region, and service."
---

Use AWS Signature v4 to call AWS APIs, such as S3 or API Gateway, with an access key. Kurlo signs every request as the AWS SDKs do.

1. In **Authorization**, choose **AWS Signature v4**.
2. Enter the access key and the secret key. Use `{{variables}}` from a secret environment variable rather than typing the keys in.
3. Enter the service name, such as `s3` or `execute-api`, and the region, such as `us-east-1`.
4. For temporary credentials from STS, an assumed role or AWS SSO, also enter the **Session token**.

Kurlo computes the canonical request, derives the signing key, and adds the `Authorization`, `x-amz-date` and `x-amz-content-sha256` headers.

## Limits and details

- **Session token.** Kurlo sends it as `x-amz-security-token` and includes it in `SignedHeaders`, as AWS requires: a token that is sent but not signed is rejected.
- **Large bodies.** A file body is hashed as it is read, without loading it into memory, so large S3 uploads sign without a size limit.

## See also

- [Secret managers](/docs/guides/environments/secret-managers/)
- [Inheriting auth](/docs/guides/authentication/inheritance/)
- [HTTP](/docs/guides/request-types/http/)
