FROM alpine:3.22 AS runtime

RUN apk add --no-cache ca-certificates curl jq unzip
COPY runtime.json /runtime.json
ARG TARGETARCH
RUN version="$(jq -er .version /runtime.json)" \
    && asset="linux_${TARGETARCH}" \
    && checksum="$(jq -er --arg asset "$asset" '.sha256[$asset]' /runtime.json)" \
    && curl --fail --silent --show-error --location --retry 2 -o /tmp/pocketbase.zip \
        "https://github.com/pocketbase/pocketbase/releases/download/v${version}/pocketbase_${version}_${asset}.zip" \
    && printf '%s  %s\n' "$checksum" /tmp/pocketbase.zip | sha256sum -c \
    && mkdir /out \
    && unzip -j /tmp/pocketbase.zip pocketbase -d /out \
    && chmod 0755 /out/pocketbase

FROM alpine:3.22
RUN apk add --no-cache ca-certificates

WORKDIR /app

COPY --from=runtime /out/pocketbase /app/pocketbase

COPY pb_hooks /app/pb_hooks
COPY pb_migrations /app/pb_migrations
COPY container-start.sh /app/container-start.sh
RUN sed -i 's/\r$//' /app/container-start.sh

ARG ATTENDANCE_RELEASE=local
ENV ATTENDANCE_RELEASE=$ATTENDANCE_RELEASE
LABEL org.opencontainers.image.revision=$ATTENDANCE_RELEASE

EXPOSE 8090

ENTRYPOINT ["/bin/sh", "/app/container-start.sh"]
CMD ["serve", "--dev=false", "--http=[::]:8090", "--dir=/pb_data", "--hooksDir=/app/pb_hooks", "--migrationsDir=/app/pb_migrations"]
