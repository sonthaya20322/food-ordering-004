import type { Metadata } from "next";
import { BoardScreen } from "./board-screen";

export const metadata: Metadata = { title: "จอเรียกคิว", robots: { index: false } };

export default function BoardPage() {
  return <BoardScreen />;
}
