# security-audit

## Metadata
- name: security-audit
- description: Systematic security review covering OWASP Top 10, dependency vulnerabilities, and secure coding patterns
- triggers: ["security audit", "security review", "check vulnerabilities", "security scan", "pentest"]
- agents: [security, qa]

## Workflow
1. Scan dependencies for known vulnerabilities (CVEs) [Verify: dependency scan results documented]
2. Check for injection vulnerabilities — SQL injection, XSS, command injection, path traversal [Verify: no injection vectors found]
3. Check authentication and authorization — proper session handling, RBAC enforcement, token validation [Verify: auth checks present on all protected routes]
4. Check for sensitive data exposure — API keys, passwords, PII in logs, unencrypted storage [Verify: no secrets in code or logs]
5. Check for insecure configurations — debug mode in production, permissive CORS, missing security headers [Verify: security headers configured]
6. Check input validation — all user inputs validated and sanitized at system boundaries [Verify: input validation present]
7. Document all findings with severity (Critical, High, Medium, Low, Info) and remediation steps

## Anti-Rationalization
| Excuse | Counter-Argument |
|---|---|
| "We're behind a firewall" | Internal networks are breached regularly. Zero-trust means every service validates every request. |
| "This is just an internal tool" | Internal tools handle internal data, which is often more sensitive than external data. |
| "We'll add security later" | Security retrofitting costs 10-100x more than building it in. The breach happens before "later" arrives. |
| "It's a low-severity finding" | Low-severity findings chain together. Three low-severity issues become one critical exploit path. |

## Violation Indicators
- Hardcoded credentials or API keys in source code
- SQL queries built with string concatenation
- User input rendered without sanitization
- Missing authentication checks on API endpoints
- Overly permissive file or directory permissions
- Debug/verbose logging of sensitive data

## Exit Criteria
- [ ] Dependency vulnerability scan completed (verifiable via scan output)
- [ ] No critical or high severity vulnerabilities remain unaddressed (verifiable via findings report)
- [ ] All user inputs validated at system boundaries (verifiable via code inspection)
- [ ] No secrets in source code (verifiable via secret scanning tool output)
- [ ] Security headers configured for web endpoints (verifiable via response inspection)
