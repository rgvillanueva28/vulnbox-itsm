FROM node:22 AS ui
WORKDIR /src/web
COPY web/package*.json ./
RUN npm install
COPY web/ ./
RUN npm run build

FROM golang:1.23 AS build
WORKDIR /src
COPY go.mod go.sum ./
COPY *.go ./
COPY --from=ui /src/web/dist ./web/dist
RUN CGO_ENABLED=0 go build -ldflags="-s -w" -o /itsm-lab .

FROM scratch AS bin
COPY --from=build /itsm-lab /itsm-lab
