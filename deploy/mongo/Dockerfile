# MongoDB for Railway: one server as a replica set (transactions need one), with a password.
FROM mongo:8
COPY start.sh /start.sh
RUN chmod +x /start.sh
CMD ["/start.sh"]
