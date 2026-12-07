import { register } from '#controllers';
import { Router } from 'express';

export const authRoutes = Router()

authRoutes.post("/register", register)