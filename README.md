# Танцевальная студия «Звезда»

Учебная CRM для администратора и преподавателей. В системе можно вести группы и карточки учеников, планировать занятия, отмечать посещаемость, оформлять абонементы и учитывать оплаты.

## Что установить

Для локального запуска понадобятся Node.js 24 LTS с npm, pnpm 12 и Docker Desktop с Docker Compose. Для команды клонирования нужен Git. Можно также скачать ZIP с GitHub и распаковать его. PostgreSQL 17 запускается внутри Docker. Команды ниже рассчитаны на Windows PowerShell.

Проверьте установку. Для проекта использовались Node.js 24.21.0 и pnpm 12.4.1.

```powershell
node --version
npm.cmd install --global pnpm@12.4.1
pnpm.cmd --version
docker compose version
```

## Первый запуск

**1. Откройте корневую папку проекта.** В ней должны находиться `compose.yaml`, `backend` и `frontend`. При использовании Git выполните:

```powershell
git clone https://github.com/AliceecilaKhm/dance-studio-vkr.git
cd dance-studio-vkr
```

**2. Создайте настройки для новой установки.** Выполните блок один раз из корневой папки. Он создаст два локальных файла настроек, сгенерирует пароли и покажет данные для первого входа. Сохраните пароль администратора. Файлы `.env` содержат секреты и исключены из Git.

```powershell
if ((Test-Path .env) -or (Test-Path backend/.env)) { throw 'Файл настроек уже существует. Для повторного запуска используйте раздел ниже.' }
$dbPassword = node -p "require('node:crypto').randomBytes(24).toString('hex')"
$jwtSecret = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$adminPassword = 'Z9' + (node -p "require('node:crypto').randomBytes(12).toString('hex')")
@("POSTGRES_USER=dance_admin","POSTGRES_DB=dance_studio","POSTGRES_PASSWORD=$dbPassword") | Set-Content .env -Encoding ascii
@("DATABASE_URL=postgresql://dance_admin:${dbPassword}@localhost:5433/dance_studio","JWT_SECRET=$jwtSecret","ADMIN_LOGIN=studio_admin","ADMIN_PASSWORD=$adminPassword") | Set-Content backend/.env -Encoding ascii
Write-Host "Логин: studio_admin   Пароль: $adminPassword"
```

**3. Запустите Docker Desktop**, дождитесь запуска движка и выполните:

```powershell
docker compose up -d --wait db
cd backend
pnpm.cmd install --frozen-lockfile
pnpm.cmd exec prisma generate --config prisma7.config.ts
pnpm.cmd exec prisma migrate deploy --config prisma7.config.ts
pnpm.cmd exec prisma db seed --config prisma7.config.ts
pnpm.cmd start:dev
```

Миграции создают таблицы, а seed создаёт первую активную учётную запись с ролью ADMIN. В новой базе оставьте логин **studio_admin** именно в таком написании: по нему сервер узнаёт главного администратора. Другие администраторы могут увидеть его карточку, но не могут изменить его учётную запись или отключить доступ. Если в базе уже есть администратор, seed завершится без создания новой записи и без сброса пароля.

**4. Оставьте терминал бэкенда открытым.** Во втором терминале, открытом в корне проекта, выполните:

```powershell
cd frontend
pnpm.cmd install --frozen-lockfile
pnpm.cmd dev
```

Откройте адрес **Local**, который напечатает Vite (обычно http://localhost:5173). Войдите под `studio_admin` с паролем из шага 2. Сервер API работает на порту 3000, PostgreSQL — на 5433.

## Что посмотреть после входа

Свежая база содержит только главного администратора. Пустое расписание при первом входе ожидаемо.

1. В разделе **Преподаватели → Добавить пользователя** создайте преподавателя с логином и паролем.
2. Создайте группу и ученика с контактом родителя. В карточке преподавателя назначьте ему группу.
3. Откройте **Расписание → Залы студии**, добавьте зал, затем создайте занятие через меню постоянного расписания. Откройте занятие, чтобы посмотреть его карточку и посещаемость.
4. Для проверки второго кабинета откройте приложение в приватном окне и войдите под преподавателем. В разделе **Напоминания** доступны его задачи и занятия на сегодня.

## Повторный запуск и остановка

После первого запуска настройки, зависимости и учётная запись уже созданы. Запустите Docker Desktop. В первом терминале из корня проекта:

```powershell
docker compose up -d --wait db
cd backend
pnpm.cmd start:dev
```

Во втором терминале из корня проекта:

```powershell
cd frontend
pnpm.cmd dev
```

Для остановки нажмите Ctrl+C в обоих терминалах и выполните `docker compose stop` из корня. Данные сохраняются в томе PostgreSQL. Если при старте появляется `ECONNREFUSED`, проверьте `docker compose ps`: сервис db должен быть healthy. Затем перезапустите бэкенд.

