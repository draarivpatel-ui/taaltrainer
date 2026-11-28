# Security policy

## Reporting a vulnerability

Use the private GitHub Security Advisory form at [Report a vulnerability](https://github.com/draarivpatel-ui/taaltrainer/security/advisories/new). Do not open a public issue, pull request or discussion with exploit details.

Never include a live secret, token, cookie, private key, victim hostname or proprietary payload in a report. Use synthetic values and redacted transcripts.

## Supported versions

| Version | Status |
| --- | --- |
| latest `main` | Supported |

Security fixes are applied to the latest state of the default branch.

## Scope

This policy covers the TaalTrainer browser application, including the AudioWorklet synthesis processors, the cyclic taal loops and avartan wheel, the call-and-response lessons, the microtiming analyzer, the free-hand transcription into bol notation, local persistence and browser rendering.

In scope:

- A cross-site scripting or HTML injection path through rendered bol notation, lesson content, transcription output or imported text.
- An audio capture boundary flaw: the microphone analyzer is documented as local-only, so any path that sends audio or timing data off the device is in scope.
- A lesson, notation or transcription import flaw that executes attacker-controlled code or corrupts persisted state beyond the documented data model.
- An export or copy-paste escaping flaw that makes generated output execute a formula or script when opened in another application.

Out of scope:

- Browser vulnerabilities, operating system compromise or physical access to the machine, including browser audio implementation bugs.
- Damage caused by modified copies of the static application that do not come from this repository.
- The pedagogical or musicological accuracy of the lessons and transcription, unless a report shows a specific validation or output integrity failure.

## Coordinated disclosure

- Acknowledgment: within 3 business days.
- Initial triage: within 14 calendar days.
- Fix or mitigation target: within 90 calendar days for confirmed reports.
- Coordinated public disclosure: up to 90 days by default, adjusted by mutual agreement when exploitation or user risk requires a different date.
