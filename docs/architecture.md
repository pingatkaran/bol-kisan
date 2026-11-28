# Bol Kisan Architecture

## Runtime flow

```mermaid
flowchart LR
    U[Farmer or reviewer] --> W[React web app]
    W --> S[Browser speech recognition]
    W --> P[Deterministic phrase parser]
    W --> A[FastAPI API]
    A --> D[Versioned demo JSON]
    A --> C[Comparison service]
    W --> T[Browser speech synthesis]
    A -. optional .-> X[Cartesia TTS]
```

The frontend owns the conversation state and displays the transcript, correction controls, confirmation step, result, and recovery actions. The backend owns input validation, unit conversion, money arithmetic, recommendation logic, dataset metadata, and the optional provider call.

## Conversation states

```text
welcome → review → confirm → loading → result
                     ↑          ↓
                     └── error ─┘
```

Starting again aborts a pending comparison, stops recognition, stops speech output, and clears the draft and result. Choosing correction returns to review. The compare request is sent only from the confirmation state.

## Deployment

Docker Compose starts an API container on host port 8000 and an Nginx frontend on host port 4173. Nginx serves the built React application and forwards `/api/*` and `/health` to the API container.

The Render Blueprint builds the root multi-stage Dockerfile as one web service. That image compiles the React app, copies it into the FastAPI image, and mounts it after the API routes. This same-origin production layout works on Render's free plan without relying on inbound private-network traffic between free services.

## Data and arithmetic

The fixture contains crop and mandi identifiers, localized labels, aliases, a sample price per quintal, and a sample transport cost for the full lot. The client sends identifiers and confirmed quantity only. Client-supplied prices and costs are never accepted.

Python `Decimal` converts quantities. Monetary results are rounded to whole rupees with half-up rounding. Every response includes the dataset version, prepared date, live-data flag, disclaimer, and excluded-cost list.
