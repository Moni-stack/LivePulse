# LivePulse – Real-Time Interactive Polling Platform

LivePulse is a real-time polling platform that allows hosts to create and share interactive polls while participants vote instantly without requiring an account. Results update live as votes come in, providing an engaging audience interaction experience.

## Features

- **Host Authentication:** Secure signup and login using JWT authentication.
- **Poll Creation:** Create and manage polls through an interactive dashboard.
- **Multiple Poll Types:** Support for different interactive formats, including standard polls, quizzes, and word clouds.
- **Flexible Participation:** Participants can vote anonymously or enter their names.
- **Live Results:** Real-time result updates without refreshing the page.
- **Live Dashboard:** Monitor poll responses and results as votes arrive.
- **Shareable Poll Links:** Share polls through unique URLs.
- **Responsive UI:** Clean and interactive interface for hosts and participants.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, JavaScript, CSS |
| Backend | Go, Gin |
| Database | MongoDB Atlas |
| Real-time Messaging | Redis Pub/Sub |
| Live Communication | WebSockets |
| Authentication | JWT |
| Frontend Deployment | Vercel |
| Backend Deployment | Render |
| Redis Hosting | Upstash |

## Application Architecture

LivePulse uses a separate frontend and backend architecture.

1. React handles poll creation, voting, authentication, and results visualization.
2. Go (Gin) provides REST APIs, validates requests, and manages poll operations.
3. MongoDB stores host accounts, polls, and voting data.
4. Redis Pub/Sub distributes vote-submission notifications.
5. WebSockets deliver notifications to connected clients, triggering updated result retrieval without manual refreshes.

## Project Structure

```text
LivePulse/
│
├── backend/
│   ├── cmd/
│   │   └── server/
│   ├── internal/
│   │   ├── config/
│   │   ├── handlers/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── realtime/
│   │   ├── repositories/
│   │   ├── routes/
│   │   └── services/
│   ├── go.mod
│   └── go.sum
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── AuthPage.jsx
│   │   ├── CreatePoll.jsx
│   │   ├── VotePage.jsx
│   │   └── ...
│   └── package.json
│
└── README.md
```

## Getting Started

### Prerequisites

- Go installed
- Node.js and npm installed
- MongoDB (local installation or MongoDB Atlas)
- Redis (local installation or Upstash)

### 1. Clone the repository

```bash
git clone https://github.com/Moni-stack/LivePulse.git
cd LivePulse
```

### 2. Configure the backend

Navigate to the backend directory:

```bash
cd backend
go mod download
```

Configure the required environment variables using your backend configuration.

These include:

- MongoDB connection URI
- Redis connection URL
- JWT authentication secret (`AUTH_SECRET`)
- Any other environment variables required by the backend

### 3. Start MongoDB and Redis (local setup)

For Linux/Ubuntu users with MongoDB and Redis installed:

Start MongoDB:

```bash
sudo systemctl start mongod
```

Start Redis:

```bash
sudo systemctl start redis-server
```

> **Note:** If you use MongoDB Atlas and Upstash Redis, you do not need to start these local services. Configure their connection URLs instead.

### 4. Run the Go backend

From the `backend` directory:

```bash
go run ./cmd/server
```

The backend starts on the configured port (8080 by default locally).

### 5. Run the React frontend

Open another terminal from the project root:

```bash
cd frontend
npm install
```

Configure the frontend environment variable:

```env
VITE_API_URL=http://localhost:8080
```

For local development, use your local backend URL. For deployment, use your deployed backend URL.

Start the frontend:

```bash
npm run dev
```

The development server will provide a local URL, usually:

```text
http://localhost:5173
```

## Screenshots

### Host Dashboard
![Host Dashboard](screenshots/dashboard.png)

### Create Poll
![Create Poll](screenshots/create-poll.png)

### Participant Voting
![Participant Voting](screenshots/voting-page.png)

### Live Results
![Live Results](screenshots/live-results.png)
## Deployment

LivePulse is deployed using:

- **Frontend:** Vercel
- **Backend:** Render
- **Database:** MongoDB Atlas
- **Redis:** Upstash

### Live Application

**Frontend:** https://livepulse-fxo8qijwv-monisha-ss-projects.vercel.app

**Backend:** https://livepulse-s62x.onrender.com

**Health Check:** https://livepulse-s62x.onrender.com/health

## Security

- JWT-based authentication protects host-only operations.
- Participants can access polls and vote without creating accounts.
- Backend validation handles incoming requests.
- Sensitive credentials are configured through environment variables.
- WebSocket connections validate allowed application origins.

## Key Technical Highlights

- Implemented host authentication and protected backend routes using JWT.
- Integrated MongoDB for persistent poll and voting data.
- Implemented Redis Pub/Sub for distributing vote events.
- Integrated WebSockets for real-time result notifications.
- Designed separate access flows for hosts and participants.
- Organized backend code into handlers, services, repositories, middleware, and models.

## Author

**Monisha S**

Developed as part of the GUVI Developer Internship task.
