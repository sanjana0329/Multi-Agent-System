# Fuseki with Kyudo's start script and dataset config inside the image, so it never depends on
# who owns the files in the checkout (the base image runs as its own user, uid 9008).
FROM secoresearch/fuseki:6.3.0
COPY --chmod=0755 start.sh /kyudo-start.sh
COPY --chmod=0644 kyudo.ttl /fuseki-base/kyudo.ttl
ENTRYPOINT ["/kyudo-start.sh"]
