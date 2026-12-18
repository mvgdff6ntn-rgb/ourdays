# Our Days · 우리끼리 공유 일기

친구들끼리 쓰는 공유 일기장이에요. Claude 계정 없이 브라우저에서 열 수 있고, 홈 화면에 추가하면 앱처럼 쓸 수 있어요.

- 캘린더에서 날짜를 고르면 그날의 공유 피드가 보여요.
- 일기, 독서, 영화, 식사 중 하나를 골라 글과 사진을 올려요.
- 댓글, 앨범, 내 정보(닉네임, 프로필 사진) 기능이 있어요.
- 입장 코드를 아는 친구만 들어올 수 있어요.

## 설치 방법 (처음 한 번만)

### 1. Supabase 만들기 (무료)
1. https://supabase.com 에 가입하고 **New project** 를 눌러 프로젝트를 만들어요. 지역은 Seoul 또는 Tokyo를 고르세요.
2. 왼쪽 메뉴에서 **SQL Editor** 를 열어요. 이 저장소의 `schema.sql` 내용을 통째로 붙여넣어요.
3. 맨 아래 `'여기에-우리만-아는-코드'` 를 친구들과 쓸 **입장 코드**로 바꾸고 **Run** 을 눌러요. 코드는 길게 정하는 게 안전해요.
4. **Authentication → Sign In / Providers** 로 가서 **Allow anonymous sign-ins** 를 켜고 저장해요.
5. **Project Settings → API** (또는 **API Keys**) 에서 아래 두 가지를 복사해요.
   - Project URL (`https://xxxx.supabase.co`)
   - anon / publishable 키
   - service_role 키나 secret 키는 절대 쓰면 안 돼요!

### 2. config.js 채우기
`config.js` 의 `url` 과 `anonKey` 에 위에서 복사한 값을 넣어요.

### 3. GitHub Pages 켜기
저장소의 **Settings → Pages** 에서 Source를 **Deploy from a branch**, 브랜치를 `main` / `/ (root)` 로 정하고 저장해요.
1~2분 뒤 `https://<깃허브아이디>.github.io/<저장소이름>/` 주소가 생겨요.

### 4. 친구 초대
친구에게 **주소**와 **입장 코드**를 알려주세요. 처음 한 번 코드와 닉네임을 넣으면 그 기기에서는 계속 들어가져요.

## 휴대폰 앱처럼 쓰기
- **아이폰(사파리)**: 공유 버튼 → **홈 화면에 추가**
- **안드로이드(크롬)**: 메뉴(⋮) → **홈 화면에 추가** 또는 **앱 설치**

## 알아두기
- 입장 코드를 바꾸려면 Supabase SQL Editor 에서 아래를 실행해요. 이미 들어온 친구는 그대로 쓸 수 있어요.
  `update public.room set code = '새코드';`
- 브라우저 데이터를 지우거나 다른 기기에서 열면 코드를 다시 넣어야 해요. 이때는 새 멤버로 들어가서, 예전 기기에서 쓴 글은 수정하거나 지울 수 없어요.
- 모르는 사람을 내보내려면 Supabase **Table Editor → members** 에서 그 줄을 지우고, 입장 코드도 바꿔주세요.
- 무료 요금제 한도는 데이터베이스 500MB, 사진 저장 1GB예요. 사진은 자동으로 작게 줄여서 올라가요.
- 무료 프로젝트는 일주일 동안 아무도 안 쓰면 일시정지돼요. Supabase 대시보드에서 다시 켤 수 있어요.
