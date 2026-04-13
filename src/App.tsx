/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Circle, RotateCcw, Trophy, User, LogIn, LogOut, Plus, Users, Copy, Check } from 'lucide-react';
import { auth, db } from './firebase';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  doc, 
  setDoc, 
  updateDoc, 
  onSnapshot, 
  collection, 
  query, 
  where, 
  getDocs,
  serverTimestamp,
  Timestamp
} from 'firebase/firestore';

type PlayerSymbol = 'X' | 'O';
type Player = PlayerSymbol | null;
type GameStatus = 'waiting' | 'playing' | 'finished';

interface GameData {
  id: string;
  board: Player[];
  isXNext: boolean;
  winner: Player | 'Draw';
  winningLine: number[] | null;
  status: GameStatus;
  players: Record<string, PlayerSymbol>;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [currentGame, setCurrentGame] = useState<GameData | null>(null);
  const [availableGames, setAvailableGames] = useState<GameData[]>([]);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  const winningCombinations = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Available Games Listener
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'games'), where('status', '==', 'waiting'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const games = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as GameData));
      setAvailableGames(games);
    });
    return () => unsubscribe();
  }, [user]);

  const [error, setError] = useState<string | null>(null);

  const login = async () => {
    setError(null);
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      console.error("Login failed:", err);
      setError(err.message || "Login failed. Please check if popups are blocked.");
    }
  };

  const logout = () => signOut(auth);

  const createGame = async () => {
    if (!user) return;
    const gameId = Math.random().toString(36).substring(2, 9);
    const newGame: Partial<GameData> = {
      board: Array(9).fill(null),
      isXNext: true,
      winner: null,
      winningLine: null,
      status: 'waiting',
      players: { [user.uid]: 'X' },
      createdAt: serverTimestamp() as Timestamp,
      updatedAt: serverTimestamp() as Timestamp,
    };
    await setDoc(doc(db, 'games', gameId), newGame);
    joinGame(gameId);
  };

  const joinGame = (gameId: string) => {
    const unsubscribe = onSnapshot(doc(db, 'games', gameId), async (snapshot) => {
      if (!snapshot.exists()) return;
      const data = { id: snapshot.id, ...snapshot.data() } as GameData;
      
      // If we are joining a waiting game as the second player
      if (data.status === 'waiting' && user && !data.players[user.uid]) {
        await updateDoc(doc(db, 'games', gameId), {
          status: 'playing',
          [`players.${user.uid}`]: 'O',
          updatedAt: serverTimestamp()
        });
      }
      
      setCurrentGame(data);
    });
    return unsubscribe;
  };

  const checkWinner = (squares: Player[]) => {
    for (const [a, b, c] of winningCombinations) {
      if (squares[a] && squares[a] === squares[b] && squares[a] === squares[c]) {
        return { winner: squares[a], line: [a, b, c] };
      }
    }
    if (squares.every(square => square !== null)) {
      return { winner: 'Draw' as const, line: null };
    }
    return null;
  };

  const handleClick = async (index: number) => {
    if (!currentGame || !user) return;
    const { board, isXNext, players, status, winner } = currentGame;
    
    const mySymbol = players[user.uid];
    const isMyTurn = (isXNext && mySymbol === 'X') || (!isXNext && mySymbol === 'O');

    if (board[index] || winner || status !== 'playing' || !isMyTurn) return;

    const newBoard = [...board];
    newBoard[index] = mySymbol;

    const result = checkWinner(newBoard);
    const updates: any = {
      board: newBoard,
      isXNext: !isXNext,
      updatedAt: serverTimestamp()
    };

    if (result) {
      updates.winner = result.winner;
      updates.winningLine = result.line;
      updates.status = 'finished';
    }

    await updateDoc(doc(db, 'games', currentGame.id), updates);
  };

  const copyGameId = () => {
    if (!currentGame) return;
    navigator.clipboard.writeText(currentGame.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const leaveGame = () => setCurrentGame(null);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brutal-white">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
          className="w-12 h-12 border-4 border-brutal-black border-t-brutal-blue rounded-full"
        />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-brutal-white">
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center">
          <h1 className="text-6xl font-display font-black uppercase tracking-tighter mb-8">
            Tic Tac Toe <span className="text-brutal-blue">Pro</span>
          </h1>
          <button onClick={login} className="brutal-btn bg-brutal-yellow flex items-center gap-3 text-lg">
            <LogIn size={24} />
            Login with Google to Play
          </button>
          {error && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 p-3 brutal-border bg-brutal-red text-white text-xs font-bold uppercase"
            >
              {error}
            </motion.div>
          )}
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-brutal-white">
      {/* Header */}
      <div className="fixed top-0 left-0 right-0 p-4 flex justify-between items-center bg-white border-b-2 border-brutal-black z-20">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 brutal-border bg-brutal-yellow flex items-center justify-center font-black">T</div>
          <span className="font-display font-black uppercase tracking-tight">TTT Pro</span>
        </div>
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1 brutal-border bg-white">
            <User size={14} />
            <span className="text-xs font-bold uppercase">{user.displayName}</span>
          </div>
          <button onClick={logout} className="p-2 brutal-border bg-white hover:bg-brutal-red hover:text-white transition-colors">
            <LogOut size={18} />
          </button>
        </div>
      </div>

      {!currentGame ? (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-2xl mt-16"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Create Section */}
            <div className="brutal-border p-8 bg-brutal-yellow flex flex-col items-center text-center">
              <Plus size={48} className="mb-4" />
              <h2 className="text-3xl font-display font-black uppercase mb-2">Host Game</h2>
              <p className="text-sm font-bold opacity-70 mb-8 uppercase tracking-wider">Start a new session and invite a friend</p>
              <button onClick={createGame} className="brutal-btn bg-white w-full">Create Lobby</button>
            </div>

            {/* Join Section */}
            <div className="brutal-border p-8 bg-white flex flex-col">
              <div className="flex items-center gap-3 mb-6">
                <Users size={32} />
                <h2 className="text-2xl font-display font-black uppercase">Join Game</h2>
              </div>
              
              <div className="flex-1 overflow-y-auto max-h-[300px] space-y-4 pr-2">
                {availableGames.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center opacity-40 py-8">
                    <p className="font-bold uppercase text-xs tracking-widest">No active lobbies</p>
                  </div>
                ) : (
                  availableGames.map(game => (
                    <div key={game.id} className="brutal-border p-4 bg-gray-50 flex justify-between items-center group hover:bg-brutal-blue hover:text-white transition-colors">
                      <div>
                        <p className="text-[10px] font-black uppercase opacity-60">Lobby ID</p>
                        <p className="font-mono font-bold">{game.id}</p>
                      </div>
                      <button onClick={() => joinGame(game.id)} className="brutal-btn bg-white text-brutal-black py-1 px-4 text-xs group-hover:bg-brutal-yellow">Join</button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </motion.div>
      ) : (
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex flex-col items-center w-full max-w-md mt-16"
        >
          {/* Game Info */}
          <div className="w-full flex justify-between items-end mb-8">
            <div>
              <h2 className="text-4xl font-display font-black uppercase leading-none">
                {currentGame.status === 'waiting' ? 'Waiting...' : 'Playing'}
              </h2>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 brutal-border bg-brutal-yellow">ID: {currentGame.id}</span>
                <button onClick={copyGameId} className="p-1 brutal-border bg-white hover:bg-gray-100">
                  {copied ? <Check size={12} className="text-green-600" /> : <Copy size={12} />}
                </button>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-black uppercase opacity-60">You Are</p>
              <div className="flex items-center gap-2 justify-end">
                <span className="text-2xl font-display font-black uppercase">{currentGame.players[user.uid]}</span>
                {currentGame.players[user.uid] === 'X' ? <X size={20} strokeWidth={3} /> : <Circle size={18} strokeWidth={3} />}
              </div>
            </div>
          </div>

          {/* Turn Indicator */}
          <div className="w-full grid grid-cols-2 gap-4 mb-8">
            <div className={`brutal-border p-3 flex flex-col items-center transition-colors ${currentGame.isXNext && currentGame.status === 'playing' ? 'bg-brutal-yellow' : 'bg-white opacity-40'}`}>
              <span className="font-black uppercase text-[10px] tracking-widest">X's Turn</span>
            </div>
            <div className={`brutal-border p-3 flex flex-col items-center transition-colors ${!currentGame.isXNext && currentGame.status === 'playing' ? 'bg-brutal-blue text-white' : 'bg-white opacity-40'}`}>
              <span className="font-black uppercase text-[10px] tracking-widest">O's Turn</span>
            </div>
          </div>

          {/* Board */}
          <div className="relative">
            <div className="grid grid-cols-3 gap-4 brutal-border p-4 bg-brutal-black">
              {currentGame.board.map((square, i) => {
                const mySymbol = currentGame.players[user.uid];
                const isMyTurn = (currentGame.isXNext && mySymbol === 'X') || (!currentGame.isXNext && mySymbol === 'O');
                const canClick = !square && !currentGame.winner && currentGame.status === 'playing' && isMyTurn;

                return (
                  <motion.button
                    key={i}
                    whileHover={{ scale: canClick ? 0.98 : 1 }}
                    whileTap={{ scale: canClick ? 0.95 : 1 }}
                    onClick={() => handleClick(i)}
                    className={`w-24 h-24 sm:w-32 sm:h-32 bg-white flex items-center justify-center text-5xl transition-colors
                      ${currentGame.winningLine?.includes(i) ? 'bg-brutal-yellow' : ''}
                      ${canClick ? 'hover:bg-gray-50 cursor-pointer' : 'cursor-default'}
                    `}
                  >
                    <AnimatePresence mode="wait">
                      {square === 'X' && (
                        <motion.div key="X" initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }}>
                          <X size={64} strokeWidth={3} className="text-brutal-black" />
                        </motion.div>
                      )}
                      {square === 'O' && (
                        <motion.div key="O" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                          <Circle size={56} strokeWidth={3} className="text-brutal-blue" />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.button>
                );
              })}
            </div>

            {/* Winner Overlay */}
            <AnimatePresence>
              {currentGame.winner && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  className="absolute inset-0 flex flex-col items-center justify-center bg-brutal-white/90 backdrop-blur-sm z-10 brutal-border"
                >
                  <Trophy size={64} className="mb-4 text-brutal-yellow" />
                  <h2 className="text-4xl font-display font-black uppercase mb-6">
                    {currentGame.winner === 'Draw' ? "It's a Draw!" : `${currentGame.winner} Wins!`}
                  </h2>
                  <button onClick={leaveGame} className="brutal-btn bg-brutal-yellow">Back to Menu</button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button onClick={leaveGame} className="mt-8 text-[10px] font-black uppercase tracking-widest opacity-40 hover:opacity-100 transition-opacity">
            Leave Game
          </button>
        </motion.div>
      )}
    </div>
  );
}
