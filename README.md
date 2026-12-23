# 모아봄
우리 반 생각을 모아서 보는 온라인 게시판.

## 인터넷 없이 켜기
`실행하기.bat` 더블클릭 (Node.js 필요). 이때는 '연습 모드'로, 이 컴퓨터에만 저장돼요.

## 학생과 함께 쓰기
1. Supabase SQL Editor에서 `supabase/setup.sql` 실행 (맨 아래 비밀번호를 바꿔서)
2. `js/config.js`에 주소와 공개용 키 넣기
3. 배포

## 패들렛 자료 옮기기
패들렛에서 공유 → 내보내기 → CSV로 받은 뒤, 모아봄 첫 화면의 '가져오기'.

## 알아둘 점
- 파일은 하나에 20MB까지. 더 크면 구글 드라이브 링크를 붙여요.
- 게시물을 지워도 올린 파일은 Supabase 보관함(md-files)에 남아요.
- 올린 파일은 주소를 아는 사람이면 볼 수 있어요.

QR 코드: qrcode-generator (MIT, Kazuhiko Arase)

## 추가 기능 적용
`supabase/update1.sql` 을 SQL Editor 에서 한 번 실행하면 방문자 권한, 게시판 비밀번호, 50MB 업로드가 켜집니다.
