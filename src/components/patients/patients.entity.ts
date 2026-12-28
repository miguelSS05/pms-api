import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'patients' })
export class Patient {
  @PrimaryGeneratedColumn('uuid')
  public id!: string;

  @Column({ name: 'first_name', type: 'varchar', length: 100 })
  public firstName!: string;

  @Column({ name: 'last_name', type: 'varchar', length: 100 })
  public lastName!: string;

  @Index('idx_patients_email', { unique: true })
  @Column({ type: 'varchar', length: 150, unique: true })
  public email!: string;

  @Column({ name: 'document_id', type: 'varchar', length: 60 })
  public documentId!: string;

  @Column({ type: 'varchar', length: 40, nullable: true })
  public phone!: string | null;

  @Index('idx_patients_mrn', { unique: true })
  @Column({ name: 'medical_record_number', type: 'varchar', length: 60, unique: true })
  public medicalRecordNumber!: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  public isActive!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  public updatedAt!: Date;
}
