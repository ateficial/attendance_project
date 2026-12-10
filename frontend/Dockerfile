FROM node:24-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

ARG ATTENDANCE_RELEASE=local
RUN npm run build
RUN printf '{"release":"%s"}\n' "$ATTENDANCE_RELEASE" > /app/dist/release.json

FROM nginx:1.30.8-alpine
ARG ATTENDANCE_RELEASE=local
LABEL org.opencontainers.image.revision=$ATTENDANCE_RELEASE
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
