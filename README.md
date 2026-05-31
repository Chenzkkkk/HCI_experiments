# ShopGuide-Pro

ShopGuide-Pro is a human-computer interaction course project built on top of `newbee-mall-pro`. The project uses a 2D e-commerce platform as an experimental carrier for a decision-stage-aware spatial AI shopping guide.

## Project Scope

This repository is prepared as the code base for an HCI assignment. The planned research prototype compares two interaction conditions:

- Baseline: a chat-style AI shopping guide.
- Proposed: a spatial AI shopping guide that anchors recommendations to product cards, product attributes, filters, highlights, and comparison panels.

The current initial version keeps the upstream mall platform as the baseline system. Later commits will add the ShopGuide-Pro interaction layer, behavior logging, condition switching, and experiment data export.

## Upstream And License

This project is a modified derivative work based on:

- Upstream repository: https://github.com/wayn111/newbee-mall-pro
- Upstream project: `newbee-mall-pro`, derived from `newbee-mall`
- License: GNU General Public License v3.0

The original license file is preserved in this repository as `LICENSE`. This repository is also distributed under GPL-3.0. Any redistribution or modification should preserve the license and attribution notices required by GPL-3.0.

## Public Repository Safety

The committed configuration is intended to be safe for a public repository:

- Real database passwords are not committed.
- Alipay private/public keys are not committed.
- Runtime logs and uploaded files are ignored by Git.
- Local environment files such as `.env` are ignored.

Use environment variables for local credentials. See `.env.example`.

## Local Configuration

The Spring Boot profile defaults to `dev`. Important environment variables:

```text
MYSQL_MASTER_URL
MYSQL_MASTER_USERNAME
MYSQL_MASTER_PASSWORD
MYSQL_SLAVE_URL
MYSQL_SLAVE_USERNAME
MYSQL_SLAVE_PASSWORD
REDIS_PASSWORD
ALIPAY_APP_ID
ALIPAY_RSA_PRIVATE_KEY
ALIPAY_PUBLIC_KEY
ALIPAY_GATEWAY
ALIPAY_LOG_PATH
WAYN_UPLOAD_DIR
```

For local development, define these in your shell, IDE run configuration, or a local `.env` file that is not committed.

## Course Project Direction

Working title:

> ShopGuide-Pro: Decision-stage Adaptive Spatial Guidance for a 2D Simulated E-commerce Platform

Core HCI idea:

The project studies whether a spatially anchored AI shopping guide can improve recommendation understanding, decision confidence, perceived cognitive load, and companionship compared with a traditional chat-only guide.

Planned modules:

- Product-card highlighting and recommendation reason labels.
- Low-interruption guide bubbles anchored to page elements.
- Decision-stage detection based on dwell time, repeated views, backtracking, and add-to-cart hesitation.
- Counterfactual product comparison explanations.
- Behavior logging and JSON/CSV export for user experiments.

## Notes

This repository is for coursework and research prototyping. It does not claim original authorship of the upstream mall system. Changes made for the HCI assignment will be recorded in later commits.
