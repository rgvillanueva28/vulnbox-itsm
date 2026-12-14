# Go and Node are not required locally: the binary is built inside Docker.
# Windows users without `make`: use scripts\lab.ps1 instead (same commands).
build:
	DOCKER_BUILDKIT=1 docker build --target bin --output type=local,dest=. .
	@echo "built ./itsm-lab"
build-windows:
	DOCKER_BUILDKIT=1 docker build --target bin --build-arg TARGETOS=windows --output type=local,dest=. .
	@echo "built ./itsm-lab.exe"
db:
	docker compose up -d db
run: db
	./itsm-lab
