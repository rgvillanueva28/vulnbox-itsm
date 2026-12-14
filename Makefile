# Go and Node are not required locally: the binary is built inside Docker.
build:
	DOCKER_BUILDKIT=1 docker build --target bin --output type=local,dest=. .
	@echo "built ./itsm-lab"
db:
	docker compose up -d db
run: db
	./itsm-lab
