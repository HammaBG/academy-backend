import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User as UserModel } from '../models/user.model';

// Fail at startup instead of signing or verifying tokens with a guessable default.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is not set. Add it to the environment before starting the server.');
}

export interface AuthenticatedRequest extends Request {
  user?: any;
}

export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing or invalid Authorization header' });
      return;
    }

    const token = authHeader.split(' ')[1];

    let decoded: any;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      res.status(401).json({ error: 'Unauthorized: Invalid token' });
      return;
    }

    if (!decoded || !decoded.id) {
      res.status(401).json({ error: 'Unauthorized: Invalid token payload' });
      return;
    }

    const user = await UserModel.findById(decoded.id);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized: User not found' });
      return;
    }

    // Attach user to request with Supabase-style compatibility mapping
    req.user = {
      id: user._id.toString(),
      email: user.email,
      role: user.role,
      user_metadata: {
        first_name: user.first_name,
        last_name: user.last_name,
        role: user.role,
        avatar_url: user.avatar_url,
        phone: user.phone,
        title: user.title,
        bio: user.bio,
        linkedin_url: user.linkedin_url
      }
    };
    
    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    res.status(500).json({ error: 'Internal server error during authentication' });
  }
};

export const isAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const user = req.user;

  const role = user?.role || user?.user_metadata?.role;
  if (!user || role !== 'admin') {
    res.status(403).json({ error: 'Forbidden: Admin access required' });
    return;
  }

  next();
};

export const authorizeRoles = (...roles: string[]) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const userRole = req.user?.role || req.user?.user_metadata?.role;
    if (!roles.includes(userRole)) {
      res.status(403).json({
        error: `Role: ${userRole} is not allowed to access this resource`,
      });
      return;
    }
    next();
  };
};

export const optionalAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      try {
        const decoded: any = jwt.verify(token, JWT_SECRET);
        if (decoded && decoded.id) {
          const user = await UserModel.findById(decoded.id);
          if (user) {
            req.user = {
              id: user._id.toString(),
              _id: user._id,
              email: user.email,
              role: user.role,
            };
          }
        }
      } catch (e) {
        // Token invalid, proceed as guest
      }
    }
    next();
  } catch (err) {
    next();
  }
};
