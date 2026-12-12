import { type DynamicModule, Global, Module } from '@nestjs/common';

import { createPool, DATABASE_POOL, DatabaseService } from './database.service.js';

@Global()
@Module({})
export class DatabaseModule {
  static forRoot(config: { databaseUrl: string }): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [
        { provide: DATABASE_POOL, useFactory: () => createPool(config.databaseUrl) },
        DatabaseService,
      ],
      exports: [DatabaseService],
    };
  }
}
