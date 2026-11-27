"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="error-page"><h1>ไม่สามารถโหลดข้อมูลได้</h1><p>กรุณาลองใหม่อีกครั้ง หากยังพบปัญหาให้ติดต่อผู้ดูแลระบบ</p><button className="button primary" onClick={reset}>ลองอีกครั้ง</button></main>;
}
