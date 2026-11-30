# Interpop: atalhos de desenvolvimento local (Linux e macOS).
# `make` sozinho lista os alvos. Fluxo comum: `make init` uma vez, depois `make up` e `make down`.

SHELL := /bin/bash
.DEFAULT_GOAL := help

BACK_URL  := http://localhost:8000
FRONT_URL := http://localhost:5173
RUN_DIR   := .dev-pids

# --strictPort: se a 5173 estiver ocupada, o Vite falha em vez de pular para a 5174,
# porta que o CORS do backend (backend/.env) não aceita.
BACK_CMD  := uv run --directory backend python manage.py runserver
FRONT_CMD := npm run dev -- --strictPort

.PHONY: help init install up down restart status logs dev back front \
        migrate superuser shell test test-back test-front typecheck lint

help: ## Lista os alvos
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-11s %s\n", $$1, $$2}'

# ── Ambiente ─────────────────────────────────────────────────────────────────

init: ## Prepara o ambiente do zero: backend/.env, dependências e banco
	test -f backend/.env || cp backend/.env.example backend/.env
	@$(MAKE) --no-print-directory install migrate
	@echo "Pronto. Crie um admin com 'make superuser' e suba com 'make up'."

install: ## Instala as dependências do backend (uv) e do frontend (npm)
	cd backend && uv sync
	npm install

# ── Servidores ───────────────────────────────────────────────────────────────

up: ## Sobe backend e frontend em segundo plano e espera responderem
	@for p in 8000 5173; do \
	  if (exec 3<>/dev/tcp/localhost/$$p) 2>/dev/null; then \
	    echo "A porta $$p já está em uso. Se for deste projeto, rode 'make down'; se não, feche o outro processo." >&2; exit 1; \
	  fi; \
	done
	@mkdir -p $(RUN_DIR)
	@# set -m põe cada servidor no próprio grupo de processos, e o 'make down' derruba o grupo
	@# inteiro (uv + python + autoreload; npm + node), sem deixar processo órfão na porta.
	@set -m; PYTHONUNBUFFERED=1 nohup $(BACK_CMD) </dev/null >$(RUN_DIR)/back.log 2>&1 & echo $$! >$(RUN_DIR)/back.pid
	@set -m; nohup $(FRONT_CMD) </dev/null >$(RUN_DIR)/front.log 2>&1 & echo $$! >$(RUN_DIR)/front.pid
	@echo "Esperando os servidores responderem..."
	@for i in $$(seq 1 60); do \
	  if curl -so /dev/null $(BACK_URL)/ && curl -so /dev/null $(FRONT_URL)/; then \
	    echo "Backend   $(BACK_URL)  (admin do Django em $(BACK_URL)/django-admin/)"; \
	    echo "Frontend  $(FRONT_URL)  <- abra este (localhost, não 127.0.0.1)"; \
	    echo "Logs: make logs   Parar: make down"; \
	    exit 0; \
	  fi; \
	  for s in back front; do \
	    if ! kill -0 $$(cat $(RUN_DIR)/$$s.pid) 2>/dev/null; then \
	      echo "O $$s caiu ao subir. Fim de $(RUN_DIR)/$$s.log:" >&2; tail -n 20 $(RUN_DIR)/$$s.log >&2; \
	      $(MAKE) --no-print-directory down >/dev/null; exit 1; \
	    fi; \
	  done; \
	  sleep 0.5; \
	done; \
	echo "Os servidores não responderam em 30 s. Veja 'make logs' e depois rode 'make down'." >&2; exit 1

# Manda SIGINT, o mesmo sinal do Ctrl+C. Com SIGTERM o processo pai do runserver
# do Django trava num lock e fica órfão junto com o uv (visto em 2026-11-30).
down: ## Para o backend e o frontend iniciados por 'make up'
	@found=; for s in back front; do \
	  f=$(RUN_DIR)/$$s.pid; [ -f $$f ] || continue; found=1; pid=$$(cat $$f); \
	  kill -INT -- -$$pid 2>/dev/null; \
	  for i in $$(seq 1 40); do kill -0 -- -$$pid 2>/dev/null || break; sleep 0.25; done; \
	  if kill -0 -- -$$pid 2>/dev/null; then \
	    kill -KILL -- -$$pid 2>/dev/null; echo "$$s não parou com Ctrl+C em 10 s e foi encerrado à força"; \
	  else echo "$$s parado"; fi; \
	  rm -f $$f; \
	done; \
	[ -n "$$found" ] || echo "Nada iniciado por 'make up' está rodando."

restart: ## Reinicia os dois (útil depois de mudar o backend/.env ou as dependências)
	@$(MAKE) --no-print-directory down
	@$(MAKE) --no-print-directory up

status: ## Mostra se backend e frontend estão respondendo
	@curl -so /dev/null $(BACK_URL)/ && echo "backend   no ar   $(BACK_URL)" || echo "backend   parado"
	@curl -so /dev/null $(FRONT_URL)/ && echo "frontend  no ar   $(FRONT_URL)" || echo "frontend  parado"

logs: ## Acompanha os logs do 'make up' (Ctrl+C sai sem parar os servidores)
	tail -n 30 -f $(RUN_DIR)/back.log $(RUN_DIR)/front.log

dev: ## Sobe os dois neste terminal, com os logs juntos (Ctrl+C para os dois)
	npx concurrently -n BACK,FRONT -c magenta,cyan --kill-others "$(BACK_CMD)" "$(FRONT_CMD)"

back: ## Só o backend, neste terminal
	$(BACK_CMD)

front: ## Só o frontend, neste terminal
	$(FRONT_CMD)

# ── Banco e Django ───────────────────────────────────────────────────────────

migrate: ## Aplica as migrations no banco local
	cd backend && uv run python manage.py migrate

superuser: ## Cria um superusuário (entra com papel admin)
	cd backend && uv run python manage.py createsuperuser

shell: ## Abre o shell do Django
	cd backend && uv run python manage.py shell

# ── Qualidade ────────────────────────────────────────────────────────────────

test: test-back test-front ## Roda os testes do backend e do frontend

test-back: ## Testes do backend (pytest)
	cd backend && uv run pytest

test-front: ## Testes do frontend (vitest)
	npm test

typecheck: ## Type-check do frontend
	npx tsc --noEmit

lint: ## ESLint e Prettier em modo verificação, como no CI
	npm run lint:check
	npm run check-format
