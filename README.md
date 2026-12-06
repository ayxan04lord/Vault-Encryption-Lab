# 🔐 Vault Encryption Lab

> **Tədris məqsədli layihə** — HashiCorp Vault Transit mühərriki və AES-256-GCM istifadə edərək zərfdə (envelope) şifrələməni nümayiş etdirir.

---

## 📋 Layihənin məqsədi

Bu layihə aşağıdakı konsepsiyaları praktiki olaraq öyrədir:

- **Zərfdə şifrələmə (Envelope Encryption)** — məlumatlar yerli olaraq simmetrik açarla şifrələnir, bu açar isə Vault tərəfindən qorunur
- **Data Encryption Key (DEK)** — hər record üçün Vault tərəfindən ayrıca bir açar yaradılır
- **Transit Secrets Engine** — Vault-un şifrələmə-servis funksiyası; açar materialı heç vaxt Vault-dan çıxmır
- **Açar Rotasiyası** — köhnə recordların silinmədən yeni versiya ilə birlikdə deşifrə edilə bilməsi

---

## 🏗️ Arxitektura

```
┌─────────────────────────────────────────────────────────┐
│                     Docker Compose                      │
│                                                         │
│  ┌──────────┐    ┌──────────┐    ┌──────────────────┐  │
│  │ React /  │───▶│ FastAPI  │───▶│  HashiCorp Vault │  │
│  │  Vite    │    │ backend  │    │  (Transit engine)│  │
│  └──────────┘    └────┬─────┘    └──────────────────┘  │
│                       │                                 │
│                  ┌────▼─────┐                           │
│                  │PostgreSQL│                           │
│                  │(şifrəli  │                           │
│                  │ məlumat) │                           │
│                  └──────────┘                           │
└─────────────────────────────────────────────────────────┘
```

### Şifrələmə axını (yazma)

```
İstifadəçi məlumatı
      │
      ▼
POST /v1/transit/datakey/plaintext/student-key
      │
      ├── plaintext DEK  ──▶  AES-256-GCM ilə məlumatı şifrələ
      │                            │
      │                            ▼
      │                    encrypted_data  ──▶  PostgreSQL
      │
      └── encrypted DEK  ──────────────────▶  PostgreSQL
            (vault:v1:...)

⚠  plaintext DEK heç vaxt DB-yə yazılmır, loglarda görünmür
```

### Oxuma axını (deşifrələmə)

```
PostgreSQL-dən  encrypted_data + encrypted_DEK  al
      │
      ▼
POST /v1/transit/decrypt/student-key  { ciphertext: encrypted_DEK }
      │
      ▼
plaintext DEK  ──▶  AES-256-GCM deşifrə  ──▶  Orijinal məlumat
      │
      ▼
plaintext DEK dərhal silinir (memory)
```

---

## 🛠️ Texnologiya yığımı

| Komponent        | Texnologiya               | Versiya   |
|------------------|---------------------------|-----------|
| Backend API      | FastAPI + Uvicorn         | 0.111 / 0.29 |
| ORM              | SQLAlchemy (async)        | 2.0       |
| Verilənlər bazası| PostgreSQL                | 16        |
| Sirr idarəetməsi | HashiCorp Vault           | 1.15      |
| Yerli şifrələmə  | Python cryptography       | 42        |
| Frontend         | React + Vite              | 18 / 5    |
| Konteyner        | Docker Compose            | v3.9      |

---

## 🚀 Sürətli başlanğıc

### 1. Tələblər

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) quraşdırılmış olmalıdır
- Docker Compose v2+

### 2. Layihəni kopyala

```bash
git clone <repo-url>
cd vault-encryption-lab
```

### 3. Mühit dəyişənlərini hazırla

```bash
cp .env.example .env
```

`.env` faylı:
```env
VAULT_DEV_ROOT_TOKEN=vault-root-token-change-me
POSTGRES_USER=vel
POSTGRES_PASSWORD=vel-secret-change-me
POSTGRES_DB=vel
LOG_LEVEL=info
```

> ✅ **Default dəyərlər olduğu kimi işləyir** — `.env.example`-dan kopyaladıqdan sonra heç nə dəyişmədən `docker compose up --build` işlətmək kifayətdir. Dəyərləri yalnız real mühitdə (production) dəyişmək lazımdır.

> ⚠️ `VAULT_DEV_ROOT_TOKEN` yalnız `vault-init` konteynerinin Vault-u bootstrap etmək üçün istifadə edir.
> Application kodu bu tokeni heç vaxt görmür — onun üçün ayrıca minimal-icazəli token yaradılır.

### 4. Layihəni işə sal

```bash
docker compose up --build
```

Servislər aşağıdakı ardıcıllıqla işə düşür:
1. **vault** — dev modu ilə başlayır
2. **vault-init** — Transit mühərrikini aktivləşdirir, `student-key` yaradır, app tokeni `/run/secrets/app_token`-ə yazır
3. **postgres** — verilənlər bazası başlayır
4. **backend** — FastAPI tətbiqi başlayır, cədvəllər avtomatik yaradılır
5. **frontend** — React interfeysi nginx ilə servis edilir

### 5. Tətbiqə daxil ol

| Servis        | URL                                    |
|---------------|----------------------------------------|
| **UI**        | http://localhost:5173                  |
| **API docs**  | http://localhost:8000/docs             |
| **Vault UI**  | http://localhost:8200 (token: .env-dəki root token) |

---

## 📡 API endpointləri

### Sağlamlıq yoxlaması
```
GET /health
```
Vault və PostgreSQL-in vəziyyətini, record sayını, cari açar versiyasını qaytarır.

### Record əməliyyatları

```
POST /records          — Yeni şifrəli record yarat
GET  /records          — Bütün recordları siyahıla (şifrəli metadata ilə)
GET  /records/{id}     — Bir recordu Vault vasitəsilə deşifrə et
```

**POST /records** nümunəsi:
```json
{
  "title": "Tələbə qeydi",
  "data": {
    "ad": "Əli Əliyev",
    "bal": 95,
    "qiymət": "A"
  }
}
```

### Admin

```
POST /admin/rotate-key   — student-key-i rotasiya et
GET  /admin/key-info     — Açar metadata-sını al
```

### Loglar

```
GET /logs?limit=100      — Təhlükəsizlik hadisə jurnalını al
```

---

## 🔄 Açar rotasiyası demosu

Bu addımlar rotasiyanın tədris məqsədi ilə nümayişini göstərir:

### Addım 1 — İlk recordu yarat
```bash
curl -X POST http://localhost:8000/records \
  -H "Content-Type: application/json" \
  -d '{"title": "v1 record", "data": {"məlumat": "rotasiyadan əvvəl"}}'
```
Nəticə: `"key_version": "v1"` — `encrypted_dek` → `vault:v1:...` ilə başlayır

### Addım 2 — Açarı rotasiya et
```bash
curl -X POST http://localhost:8000/admin/rotate-key
```
Vault `student-key`-in v2 versiyasını yaradır. V1 silinmir.

### Addım 3 — İkinci recordu yarat
```bash
curl -X POST http://localhost:8000/records \
  -H "Content-Type: application/json" \
  -d '{"title": "v2 record", "data": {"məlumat": "rotasiyadan sonra"}}'
```
Nəticə: `"key_version": "v2"` — `encrypted_dek` → `vault:v2:...` ilə başlayır

### Addım 4 — Versiyaları müqayisə et
```bash
# Hər iki recordun metadata-sını gör
curl http://localhost:8000/records
```

| Record | key_version | encrypted_dek prefiksi |
|--------|-------------|------------------------|
| #1     | v1          | `vault:v1:...`         |
| #2     | v2          | `vault:v2:...`         |

### Addım 5 — Hər ikisini uğurla deşifrə et
```bash
curl http://localhost:8000/records/1   # v1 DEK → Vault v1 ilə deşifrə edir
curl http://localhost:8000/records/2   # v2 DEK → Vault v2 ilə deşifrə edir
```

**Nəticə**: Hər iki record uğurla oxunur çünki Vault bütün versiyaları saxlayır.
Bu zərfdə şifrələmənin əsas üstünlüyüdür — açar rotasiyası mövcud məlumatların yenidən şifrələnməsini tələb etmir.

### Addım 6 — Konteyneri yenidən başlat, yenə deşifrə et
```bash
docker compose restart backend
curl http://localhost:8000/records/1
curl http://localhost:8000/records/2
```
Hər iki record hələ də oxunur çünki şifrəli DEK-lər DB-dədir, Vault isə həmişə hazırdır.

---

## 📁 Fayl strukturu

```
vault-encryption-lab/
├── docker-compose.yml          # Bütün servislərin orkestrası
├── .env.example                # Mühit dəyişənləri nümunəsi
├── .env                        # Yerli konfiqurasiyanız (git-ə daxil edilmir)
│
├── vault/
│   ├── config/vault.hcl        # Vault server konfiqurasiyas (prodaksyon ref.)
│   └── scripts/init-vault.sh   # Transit aktivasiyası, açar + policy + token
│
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   └── app/
│       ├── main.py             # FastAPI tətbiqi, CORS, lifespan
│       ├── core/
│       │   ├── config.py       # Pydantic Settings (token fayldan oxunur)
│       │   ├── database.py     # Async SQLAlchemy engine + session
│       │   └── logging.py      # Strukturlu loglama
│       ├── models/
│       │   ├── record.py       # EncryptedRecord ORM modeli
│       │   └── security_log.py # SecurityLog ORM modeli
│       ├── schemas/
│       │   ├── record.py       # Pydantic request/response sxemləri
│       │   └── log.py
│       ├── services/
│       │   ├── vault_service.py  # Vault HTTP API üzərindəki bütün əməliyyatlar
│       │   ├── crypto_service.py # AES-256-GCM yerli şifrələmə/deşifrələmə
│       │   └── log_service.py    # Audit hadisə yazma/oxuma
│       └── api/
│           ├── health.py       # GET /health
│           ├── records.py      # POST,GET /records  GET /records/{id}
│           ├── admin.py        # POST /admin/rotate-key  GET /admin/key-info
│           └── logs.py         # GET /logs
│
└── frontend/
    ├── Dockerfile
    ├── nginx.conf
    ├── vite.config.js
    └── src/
        ├── main.jsx
        ├── App.jsx             # Router + sidebar naviqasiyası
        ├── index.css           # Qaranlıq kibertəhlükəsizlik mövzusu
        ├── api/client.js       # Bütün backend çağırışları
        ├── hooks/useFetch.js   # Ümumi data-fetching hook
        └── pages/
            ├── Dashboard.jsx      # Sistem statusu, statistikalar
            ├── Records.jsx        # Record yarat, siyahıla, deşifrə et
            ├── KeyManagement.jsx  # Açar metadata, rotasiya
            └── SecurityLogs.jsx   # Audit jurnalı
```

---

## 🔒 Təhlükəsizlik qeydləri

| Prinsip | Tətbiq |
|---------|--------|
| Plaintext DEK heç vaxt saxlanılmır | `del plaintext_dek` şifrələmədən dərhal sonra |
| Plaintext DEK loglarda görünmür | `vault_service.py`-da açıq şərhlər var |
| API cavablarında DEK yoxdur | `encrypted_dek_preview` yalnız ilk 30 simvolu göstərir |
| Root token app-da yoxdur | App yalnız `vel-app` politikasına malik tokeni oxuyur |
| Token env var-da yoxdur | `/run/secrets/app_token` faylından oxunur |
| Minimal icazələr | Vault politikası yalnız datakey, decrypt, read, rotate icazələri verir |

---

## 🛑 Dayanma

```bash
docker compose down          # Konteynerləri dayandır
docker compose down -v       # Həm konteynerləri, həm də volumeları sil
```

---

## 📚 Əlavə oxu

- [HashiCorp Vault Transit Secrets Engine](https://developer.hashicorp.com/vault/docs/secrets/transit)
- [Envelope Encryption — Google Cloud](https://cloud.google.com/kms/docs/envelope-encryption)
- [AES-GCM — NIST SP 800-38D](https://csrc.nist.gov/publications/detail/sp/800-38d/final)
- [FastAPI documentation](https://fastapi.tiangolo.com/)
- [SQLAlchemy 2.0 Async](https://docs.sqlalchemy.org/en/20/orm/extensions/asyncio.html)
