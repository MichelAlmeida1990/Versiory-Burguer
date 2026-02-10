"use client";

import { useEffect, useState } from "react";
import dynamic from 'next/dynamic';
import { useWindowSize } from "@/hooks/use-window-size";

const Confetti = dynamic(() => import('react-confetti'), { ssr: false });

export function OrderConfetti({ duration = 8000 }: { duration?: number }) {
    const [windowDimensions, setWindowDimensions] = useState({ width: 0, height: 0 });
    const [recycle, setRecycle] = useState(true);

    // Hook personalizado para pegar tamanho da janela com segurança no SSR
    const size = useWindowSize();

    useEffect(() => {
        if (size.width && size.height) {
            setWindowDimensions({
                width: size.width,
                height: size.height
            });
        }
    }, [size]);

    useEffect(() => {
        // Parar de gerar novos confetes após um tempo
        const timer = setTimeout(() => {
            setRecycle(false);
        }, duration);

        return () => clearInterval(timer);
    }, [duration]);

    if (!windowDimensions.width) return null;

    return (
        <div className="fixed inset-0 pointer-events-none z-50">
            <Confetti
                width={windowDimensions.width}
                height={windowDimensions.height}
                recycle={recycle}
                numberOfPieces={200}
                gravity={0.15}
            />
        </div>
    );
}
