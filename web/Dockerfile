# Multi-stage: Node only builds the static bundle, the runtime image is just nginx serving
# it — plus proxying /api and /media/frigate (see nginx.conf).

FROM node:25-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
